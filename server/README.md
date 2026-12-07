# Compteur de voix du classement mondial

Le classement a besoin d'un endroit sur internet qui garde les compteurs, partagé par tous les joueurs.
C'est `worker.js` : un tout petit serveur pour **Cloudflare Workers** (gratuit jusqu'à 100 000 envois par jour),
avec une base de données **D1**.

## Tester sur l'ordinateur (aucun compte)

`npm run dev` fait tourner ce même serveur sur l'ordinateur, à l'adresse `/__classement`.
Les voix sont gardées dans `server/.local/classement.sqlite` (ignoré par git).
Tests : `node tools/test-classement.mjs`.

## Mettre en ligne (une seule fois)

1. Créer un compte gratuit sur cloudflare.com (à faire soi-même).
2. Dans ce dossier `server/` :
   - `npx wrangler login` (ouvre le navigateur pour se connecter)
   - `npx wrangler d1 create politobrawl` → copier le `database_id` affiché dans `wrangler.toml`
   - `npx wrangler secret put SEL` → taper une longue phrase au hasard (sert à brouiller les adresses IP)
   - `npx wrangler deploy` → affiche l'adresse du serveur, du type `https://politobrawl-classement.<nom>.workers.dev`
3. Mettre cette adresse dans `ADRESSE_EN_LIGNE`, en haut de `src/net/classement.js`, puis publier le jeu (`git push`).
   Tant que cette adresse est vide, le bouton « Classement » est caché dans le jeu publié.

Les tables sont créées toutes seules au premier appel (sinon : `npx wrangler d1 execute politobrawl --remote --file schema.sql`).
