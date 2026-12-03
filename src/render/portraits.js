// Portraits des personnages (pour le menu et l'interface).
// On photographie chaque figurine en gros plan avec un petit moteur 3D à part,
// puis on garde l'image (dataURL) pour l'afficher dans le HTML.

import * as THREE from 'three';
import { poseFigure } from './figure.js';
import { buildGameFigure } from './gameFigure.js';

const SIZE = 256;

// Combattant immobile, juste pour la pose « au repos »
const idleFighter = {
  state: 'free',
  onGround: true,
  vel: { x: 0, y: 0, z: 0 },
  dizzy: false,
  stateFrame: 0,
};

// Prépare les portraits un par un, en laissant le jeu respirer entre deux : le menu
// s'affiche tout de suite, et les portraits arrivent au fur et à mesure.
// Renvoie un objet { id: image } qui se remplit ; onReady(id, image) prévient à chaque fois.
export function createPortraits(characters, onReady = () => {}) {
  const portraits = {};
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return portraits; // pas de 3D disponible : les cartes gardent leur pastille de couleur
  }
  renderer.setSize(SIZE, SIZE, false);
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a4a, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 3, 4);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);

  function shoot(c) {
    const fig = buildGameFigure(c, { still: true });
    poseFigure(fig, idleFighter, { attacking: false, t: 1, runPhase: 0, celebrate: false });
    fig.root.rotation.y = 0.25;
    // Petit sourire en coin pour la photo
    fig.face.mouthLine.visible = false;
    fig.face.smile.visible = true;
    scene.add(fig.root);
    // La tête remplit l'image, quelle que soit la taille du perso
    fig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(fig.head);
    const middle = (box.min.y + box.max.y) / 2;
    const size = Math.max(box.max.y - box.min.y, box.max.x - box.min.x);
    camera.position.set(0.15, middle + 0.12, size * 2.35);
    camera.lookAt(0, middle - size * 0.06, 0);
    renderer.render(scene, camera);
    portraits[c.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(fig.root);
    fig.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.material && !o.userData.isOutline) o.material.dispose();
    });
    onReady(c.id, portraits[c.id]);
  }

  const waiting = [...characters];
  function next() {
    if (waiting.length) {
      shoot(waiting.shift());
      setTimeout(next, 20);
    } else {
      renderer.dispose();
      renderer.forceContextLoss(); // libère le second moteur 3D (important sur mobile)
    }
  }
  setTimeout(next, 50);
  return portraits;
}
