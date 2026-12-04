// Les arènes : la zone de combat (toujours 20 m x 20 m, au niveau y = 0) + le décor autour.
// Style « carnaval » (étape 14e) : tout est en papier mâché et en carton peint, avec une
// foule de petits personnages qui réagit au combat. Un fichier par arène, dans arenas/.
//
// build(group) construit le décor et renvoie ses réglages :
//   background, fog : couleur du fond et brouillard [début, fin]
//   hemi, sun       : lumières (couleur ciel, couleur sol, force) et soleil (couleur, force)
//   update(dt, time, focus, excitement) : animation (foule, fanions…), facultatif
//   sunPosition     : où est le soleil (facultatif)

import { GAME_STYLE } from './gameFigure.js';
import * as toon from './arenas/toon.js';
import { buildHemicycle } from './arenas/hemicycle.js';
import { buildPlateau } from './arenas/plateau.js';
import { buildSalon } from './arenas/salon.js';
import { buildElysee } from './arenas/elysee.js';
import { buildMetro } from './arenas/metro.js';

const carnival = GAME_STYLE === 'carnaval';

// Le Marché est mis de côté pour l'instant (demande de l'utilisateur, pour alléger le jeu) :
// son fichier arenas/marche.js est gardé, mais il n'est plus chargé par le jeu. Pour le remettre :
//   import { buildMarche } from './arenas/marche.js';
// et ajouter dans la liste ci-dessous :
//   { id: 'marche', ...MARCHE, build: carnival ? buildMarche : toon.buildMarket },
// (on peut toujours le regarder dans l'atelier : decors.html?arene=marche)
export const MARCHE = { id: 'marche', name: 'Le Marché', desc: 'La campagne, au plus près des gens', swatch: '#2f8f4e' };

export const ARENAS = [
  { id: 'hemicycle', name: "L'Hémicycle", desc: 'Débat houleux sous les dorures', swatch: '#b3262e', build: carnival ? buildHemicycle : toon.buildHemicycle },
  { id: 'plateau', name: 'Le Plateau Télé', desc: 'En direct, sous les projecteurs', swatch: '#29d3ff', build: carnival ? buildPlateau : toon.buildTvStudio },
  // (pas d'ancienne version : même avec GAME_STYLE = 'toon', les nouvelles arènes restent en carnaval)
  { id: 'salon', name: "Le Salon de l'Agriculture", desc: 'Caresser des vaches, serrer des mains', swatch: '#8bbf3a', build: buildSalon },
  { id: 'elysee', name: "Le Perron de l'Élysée", desc: 'Tapis rouge et photo de famille', swatch: '#d9b048', build: buildElysee },
  { id: 'metro', name: 'Le Métro', desc: 'Station Assemblée nationale, à l’heure de pointe', swatch: '#1f3f8a', build: buildMetro },
];

export function getArena(id) {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

export function randomArena() {
  return ARENAS[Math.floor(Math.random() * ARENAS.length)];
}
