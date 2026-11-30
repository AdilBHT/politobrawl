// Rendu « dessin animé » :
//   - matériaux « toon » : 3 tons seulement (ombre, milieu, lumière) au lieu d'un dégradé,
//     comme une couleur posée au pinceau
//   - contour noir : on ajoute derrière chaque forme une copie un peu plus grosse,
//     noire, dont on ne voit que le bord (technique de la « coque inversée »)

import * as THREE from 'three';

// Les 3 tons (sombre, moyen, clair), sans dégradé entre eux.
let gradientMap = null;
function getGradientMap() {
  if (!gradientMap) {
    const data = new Uint8Array([90, 170, 255]);
    gradientMap = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
    gradientMap.minFilter = THREE.NearestFilter;
    gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.needsUpdate = true;
  }
  return gradientMap;
}

export function toonMaterial(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: getGradientMap(), ...extra });
}

const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x15121a, side: THREE.BackSide });

// Ajoute un contour noir à une forme (épaisseur en mètres).
export function addOutline(mesh, thickness = 0.025, material = outlineMaterial) {
  const outline = new THREE.Mesh(mesh.geometry, material);
  // On grossit la copie de « thickness » dans chaque direction.
  mesh.geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  mesh.geometry.boundingBox.getSize(size);
  outline.scale.set(
    1 + (2 * thickness) / Math.max(size.x, 0.01),
    1 + (2 * thickness) / Math.max(size.y, 0.01),
    1 + (2 * thickness) / Math.max(size.z, 0.01),
  );
  outline.userData.isOutline = true;
  mesh.add(outline);
  return mesh;
}
