// Coiffures sculptées des persos (têtes de carnaval), réglées d'après les photos.
// Les réglages sont expliqués en haut de src/render/hair.js.
// Repères : x négatif = côté GAUCHE de l'écran quand le perso nous fait face.
// Hauteurs (front, side, nape…) : 1 = sommet du crâne, 0 = hauteur des yeux environ.

export const HAIRSTYLES = {
  // Courts, châtains, raie côté droit de l'écran, coiffés vers l'arrière avec un peu
  // de volume devant ; tempes légèrement dégarnies.
  macron: {
    front: 0.55, recession: 0.13, side: 0.18, nape: -0.35,
    top: 0.05, sides: 0.014, back: 0.025, lift: 0.045,
    partX: 0.3, sweep: -0.5, greyTemples: 0.8, grooves: 0.006, grooveFreq: 26,
  },
  // Blond platine, volumineux, grande mèche en biais sur le front, mi-longs
  // avec les pointes qui rebiquent.
  lepen: {
    front: 0.5, side: 0.1, nape: -0.3,
    top: 0.06, sides: 0.045, back: 0.05, lift: 0.02,
    partX: 0.28, sweep: -0.5, fringe: 0.08, fringeSide: -0.9, fringeVol: 0.03,
    length: 0.3, cut: 0.05, bulge: 0.07, flare: 0.11, waves: 0.006,
    grooves: 0.008, grooveFreq: 20,
  },
  // Gris, pleins, coiffés vers l'arrière avec beaucoup de volume sur le dessus.
  melenchon: {
    front: 0.6, recession: 0.06, side: 0.18, nape: -0.35,
    top: 0.075, sides: 0.018, back: 0.03, lift: 0.045,
    grooves: 0.007, grooveFreq: 22,
  },
  // Bruns, côtés très courts, dessus coiffé sur le côté (raie à gauche de l'écran).
  bardella: {
    front: 0.56, recession: 0.04, side: 0.26, nape: -0.25,
    top: 0.05, sides: 0.008, back: 0.015, lift: 0.032,
    partX: -0.3, sweep: 0.5, grooves: 0.006, grooveFreq: 26,
  },
  // Bruns, côtés courts, gros volume sur le dessus rabattu en avant et sur le côté.
  attal: {
    front: 0.5, recession: 0.02, side: 0.25, nape: -0.25,
    top: 0.09, sides: 0.01, back: 0.018, lift: 0.07,
    partX: -0.3, sweep: 0.7, fringe: 0.06, fringeSide: 0.5, messy: 0.2,
    grooves: 0.006, grooveFreq: 24,
  },
  // Gris, courts, coiffés sur le côté ; golfes très marqués.
  retailleau: {
    front: 0.62, recession: 0.22, side: 0.15, nape: -0.35,
    top: 0.025, sides: 0.014, back: 0.02,
    partX: 0.32, sweep: -0.4, grooves: 0.005, grooveFreq: 28,
  },
  // Gris foncé, très courts, front haut et dégarni.
  glucksmann: {
    front: 0.66, recession: 0.2, side: 0.2, nape: -0.3,
    top: 0.018, sides: 0.01, back: 0.014, messy: 0.25,
    grooves: 0.003, grooveFreq: 40,
  },
  // Bruns, longs, grande mèche sur le côté (raie à gauche de l'écran), ondulés.
  tondelier: {
    front: 0.5, side: 0.05, nape: -0.3,
    top: 0.045, sides: 0.042, back: 0.045,
    partX: -0.28, sweep: 0.4, fringe: 0.05, fringeSide: 0.9, fringeVol: 0.022,
    length: 0.58, cut: 0.0, bulge: 0.025, flare: 0.03, waves: 0.014,
    grooves: 0.007, grooveFreq: 18,
  },
};
