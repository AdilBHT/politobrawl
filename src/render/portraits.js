// Portraits des personnages (pour le menu et l'interface).
// On photographie chaque figurine en gros plan avec un petit moteur 3D à part,
// puis on garde l'image (dataURL) pour l'afficher dans le HTML.

import * as THREE from 'three';
import { buildFigure, poseFigure } from './figure.js';

const SIZE = 256;

// Combattant immobile, juste pour la pose « au repos »
const idleFighter = {
  state: 'free',
  onGround: true,
  vel: { x: 0, y: 0, z: 0 },
  dizzy: false,
  stateFrame: 0,
};

export function createPortraits(characters) {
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
  camera.position.set(0.3, 1.8, 2.2);
  camera.lookAt(0, 1.47, 0);

  for (const c of characters) {
    const fig = buildFigure(c.look, { badgeColor: c.color });
    fig.root.rotation.y = 0.25;
    poseFigure(fig, idleFighter, { attacking: false, t: 0, runPhase: 0, celebrate: false });
    // Petit sourire en coin pour la photo
    fig.face.mouthLine.visible = false;
    fig.face.smile.visible = true;
    scene.add(fig.root);
    renderer.render(scene, camera);
    portraits[c.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(fig.root);
    fig.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.material && !o.userData.isOutline) o.material.dispose();
    });
  }

  renderer.dispose();
  renderer.forceContextLoss(); // libère le second moteur 3D (important sur mobile)
  return portraits;
}
