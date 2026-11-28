// Réglages de Vite (l'outil qui lance et prépare le jeu).
import { defineConfig } from 'vite';

export default defineConfig({
  // Chemins relatifs : le jeu marche à la racine d'un site comme dans un sous-dossier
  // (GitHub Pages met le jeu dans https://pseudo.github.io/politobrawl/).
  base: './',
  build: {
    // Three.js est un gros morceau : on évite l'avertissement de taille
    chunkSizeWarningLimit: 1200,
  },
});
