// Le style des persos DANS LE JEU (combats et portraits). C'est le seul endroit à
// changer pour comparer, ou pour revenir à l'ancien style :
//   'carnaval' : grosses têtes en papier mâché, corps et démarches propres à chacun
//   'toon'     : ancien style dessin animé
// Les règles du combat sont les mêmes dans les deux cas (seul le dessin change).

import * as THREE from 'three';
import { buildFigure } from './figure.js';

export const GAME_STYLE = 'carnaval';

// Force de la caricature, la même pour tout le monde (1 = traits réels, 1,5 = exagérés)
const EXAGGERATION = 1.5;

// options : { suitShift } pour foncer le costume, { still: true } pour une simple photo
export function buildGameFigure(char, options = {}) {
  const base = { badgeColor: char.color, ...options };
  const fig =
    GAME_STYLE === 'carnaval'
      ? buildFigure(char.carnivalLook, { ...base, style: 'papier', exaggeration: EXAGGERATION })
      : buildFigure(char.look, base);
  // Hauteur du perso debout, cheveux compris (pour placer les étoiles, l'aura, la photo)
  fig.root.updateMatrixWorld(true);
  fig.height = new THREE.Box3().setFromObject(fig.root).max.y;
  // Hauteur du milieu de la tête
  fig.headHeight = fig.head.getWorldPosition(new THREE.Vector3()).y;
  // Couché : la grosse tête touche le sol la première, donc le corps est un peu incliné
  fig.lying = GAME_STYLE === 'carnaval' ? { tilt: 0.14, lift: 0.22 } : { tilt: 0, lift: 0.35 };
  return fig;
}
