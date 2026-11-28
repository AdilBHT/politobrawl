# Politobrawl

Jeu de baston **satirique** en 3D, dans le navigateur : des personnalités politiques françaises
caricaturées s'affrontent à coups de poing, de pied, de coups spéciaux et de supers.
Solo contre l'ordinateur, tournoi, à deux sur le même écran, ou en ligne avec un ami.
Jouable sur ordinateur et sur téléphone (installable comme une appli).

> **Jeu satirique.** Les personnages sont des caricatures créées pour le jeu, sans photo ni lien avec
> les personnes réelles, et sans prise de position : tous les bords politiques en prennent pour leur grade.

## Jouer

- **En ligne :** l'adresse GitHub Pages du dépôt (onglet *Settings → Pages*).
- **Sur son ordinateur :**
  ```bash
  npm install
  npm run dev
  ```
  puis ouvrir http://localhost:5173

## Commandes

| Action | Clavier | Téléphone | Manette |
|---|---|---|---|
| Bouger | ZQSD / flèches | joystick | stick / croix |
| Sauter | Espace | Saut | A |
| Poing / Pied | J / K | Poing / Pied | X / Y |
| Spécial / Super | L / I | Spécial / Super | B / RB |
| Garde | Shift | Garde | LB / gâchettes |
| Pause | Échap | bouton II | Start |

À deux sur un clavier : J1 = ZQSD, Espace, F G H T, R ; J2 = flèches, Entrée, K L M O, P.

## Les combattants

Macron, Le Pen, Mélenchon, Bardella, Attal, Retailleau, Glucksmann, Tondelier — chacun avec son
coup spécial, son super et sa capacité passive.

## Technique

- [Three.js](https://threejs.org) pour la 3D, [Vite](https://vitejs.dev) pour le développement.
- Figurines, décors, icônes et sons entièrement générés par le code (aucune image ni aucun son externe).
- Mode en ligne : [PeerJS](https://peerjs.com) (mise en relation), puis connexion directe entre les deux joueurs.
- Mise en ligne automatique sur GitHub Pages à chaque envoi sur `main` (`.github/workflows/deploy.yml`).

Le détail du projet (règles, organisation du code, plan) est dans [`CLAUDE.md`](CLAUDE.md).
