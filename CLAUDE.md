# Politobrawl

Jeu de combat web en 3D, satirique, avec des personnalités politiques françaises.
Inspiré du **concept** de italianbrawls.it (version italienne) : on reprend l'idée et le
ressenti des combats, **jamais** ses images, son nom, ses textes ou ses personnages.

## Pour Claude : comment travailler sur ce projet

- L'utilisateur débute : **expliquer simplement chaque étape** (ce qu'on fait et pourquoi), en français.
- Avancer étape par étape selon le plan ci-dessous. Une étape = une version jouable qu'on peut tester.
- Ne pas passer à l'étape suivante sans que l'utilisateur ait testé et validé.
- Faire un commit git à la fin de chaque étape validée.
- Toujours tester sur mobile (vue téléphone) en plus de l'ordinateur.

## Décisions prises

| Sujet | Choix |
|---|---|
| Vue | **3D** (arène 3D, caméra qui suit les deux combattants) |
| Graphismes | **Figurines caricatures** façon dessin animé : grosse tête, petit corps, rendu « toon » (3 tons) + contour noir, visages expressifs. Tout est construit par le code (pas d'images ni de modèles externes). Objectif : que ça ne fasse **pas** « dessiné par l'IA ». |
| Nouvelle DA (étape 14, en cours) | **Grosses têtes de carnaval en papier mâché**, gratuites et tout en code. Deux objectifs : reconnaître les persos tout de suite **et** avoir un style unique. Caricature « scientifique » : photo → mesures → exagération, **même règle pour tous**. Corps et démarches propres à chaque perso, mais **même zone de frappe pour tous** (l'équilibre ne change pas). |
| Personnages | **Vrais noms** des personnalités politiques françaises (voir « Règles satire » ci-dessous) |
| Modes | Solo contre l'ordi d'abord, puis 2 joueurs même écran, **multijoueur en ligne à la fin** |
| Mobile | Obligatoire : joystick virtuel + boutons tactiles, mode paysage |

## Règles du jeu

### Combat
- Combat en temps réel dans une arène 3D. On se déplace librement sur le sol de l'arène.
- **Manche** de 60 secondes. Gagne la manche celui qui met l'autre KO (barre de vie à 0) ou qui a le plus de vie à la fin du temps.
- **Match** en 2 manches gagnantes.
- Temps écoulé à égalité de vie, ou double K.O. : chacun gagne la manche.
- **Coups rapides** (appui court sur poing ou pied) : trop rapides pour être esquivés par réflexe, on les bloque. 3 coups enchaînés = **combo** : pour enchaîner, le coup précédent doit avoir touché (ou été bloqué). Le 3ᵉ coup (« coup final ») fait +40 % de dégâts, met au sol et casse la garde. Le pied rapide vise les jambes : on peut sauter par-dessus.
- **Coups forts** (appui long) : charge **courte** (0,65 s pour le poing face au Stagiaire et au début de l'Entraînement, 0,55 s face au Député, 0,45 s face au Président, à 2 et en ligne ; `heavyDelay` dans `bot.js`), **sans temps mort**. L'attaquant avance en les armant. On peut encore les interrompre au tout début ; ensuite, ils **encaissent les coups rapides** (`toughFrom`), sinon il serait plus simple d'interrompre que d'esquiver. Impossibles à parer, et 25 % des dégâts passent à travers la garde (sans mettre K.O.).
- **Esquive** = **un seul bouton. Le bon MOMENT évite le coup, la bonne DIRECTION donne le contre** (champ `evade`). Se tromper de direction, ou ne pas en donner, évite quand même le coup. La direction déjà tenue compte, sans la lâcher : sur le côté (poings), vers lui = on se baisse (pied fort, toupie), à l'opposé = on recule (pied rapide, saisie). Marge : 0,4 à 0,6 s selon le niveau contre un coup fort (tout le temps en plus pour le voir venir est aussi du temps pour l'esquiver : `slowRatio`), bien plus courte contre un coup rapide (`protectQuick`). Les attaques au ras du sol ne s'esquivent pas : il faut sauter. Une esquive ratée laisse à découvert (+25 % de dégâts) ; si on la répète trop vite, elle protège moins.
- **Le bon moment se voit sur le corps** (aucun effet par-dessus : l'utilisateur ne veut **ni cercle, ni poings qui brillent, ni bouclier**) : le bras ou la jambe part loin derrière, revient et frappe, en **un seul mouvement continu**. **Dès qu'il arme son coup, et jusqu'à l'impact, appuyer évite le coup** : réagir au premier mouvement n'est jamais trop tôt (dès 0,15 s, garanti par les tests). Un petit son aide en Entraînement et contre le Stagiaire.
- **Contre** : 0,75 s pour lancer un poing ou un pied plus rapide et plus fort (annoncé par « À TOI ! »). Contre un poing, il faut passer du côté **extérieur** du bras qui frappe. **Esquive parfaite** (bonne direction, 0,2 s avant l'impact au plus) : ralenti, et contre encore plus fort. Esquiver une onde ne donne pas de contre.
- **Garde** (maintenir) : les **poings devant le visage, sans bouclier**. Elle bloque les coups rapides (sauf le coup final, qui la casse et étourdit) et on se tourne vers l'adversaire. Garde levée au dernier moment (≤ 8 frames avant l'impact) = **parade parfaite** contre un coup rapide : l'attaquant est étourdi.
- **Endurance** (une seule jauge, fine barre verte sous la vie ; réglages dans `STAMINA`, `moves.js`) : les coups, les esquives ratées et les coups bloqués la font baisser. Un combo coûte peu, mais frapper sans pause coûte **de plus en plus cher** (`flurry`). Elle remonte quand on souffle, **jamais en garde**. À zéro = **à bout de souffle** (barre rouge) : plus lent, poings et pieds rapides 2 fois moins forts, pas de coup fort. **Règle d'or : esquiver au bon moment marche toujours, même à bout de souffle, et une esquive réussie ne coûte rien.**
- **Usure de la garde** : bloquer coûte de l'endurance (surtout un coup fort). Quand il n'en reste pas assez, la **garde cède** (4 coups forts bloqués de suite, même espacés).
- **Feintes : désactivées** (`FEINT.enabled = false` dans `moves.js`). Avec des coups forts plus courts, elles ne servent presque plus, et l'utilisateur hésitait à les garder. Les remettre = mettre `true` (joueur, ordi et entraînement), et remettre les textes d'aide.
- **La fatigue se voit sur le corps** (aucun effet ajouté) : les mains descendent, le dos se courbe, il respire fort (`poseTired`, `poseGuard`), puis il halète.
- **Face à face** : près de l'adversaire, on ne lui tourne plus le dos. Tout près, des pas de boxeur (plus lents de côté et en reculant).
- Au sol : on ne peut pas être frappé, puis on se relève invincible un court instant.
- **Coup spécial** : propre à chaque perso, se recharge avec le temps.
- **Super** : jauge qui se remplit quand on donne ET quand on reçoit des coups ; à 100 %, on peut lancer son super.
- Effets des coups : recul, étourdissement, mise au sol (KO temporaire), projection en l'air.
- **Saut** pour esquiver et attaquer depuis les airs.

### Personnages
Tous les persos ont les mêmes « emplacements », avec un contenu différent :
- un style de combat (vitesse, force, portée),
- un coup spécial unique,
- un super unique,
- une capacité passive (ex. : +10 % de dégâts sous 30 % de vie),
- 2 combos signature.

Roster actuel (validé avec l'utilisateur), données dans `src/fighters/characters.js` :

(Le style de défense de chaque perso est décrit à l'étape 15, lot 4.)

| Perso | Archétype | Spécial | Super | Passif |
|---|---|---|---|---|
| Macron | Le Stratège (équilibré) | « En même temps » : toupie devant + derrière | « 49.3 » : coup imparable | Jupitérien : parade plus facile |
| Le Pen | La Forteresse (lente, solide) | Charge frontale (ne peut pas être interrompue) | Le Grand Rassemblement : onde au sol autour (on l'évite en sautant) | Inébranlable : recule moins |
| Mélenchon | Le Tribun (distance) | Coup de gueule : onde sonore | Révolution citoyenne : onde géante qui casse la garde | Tribun : super se remplit plus vite |
| Bardella | Le Jeune Premier (rapide, fragile) | Selfie flash : élan + étourdit | Buzz viral : rafale de 5 coups | Hyperactif : spécial se recharge plus vite |
| Attal | Le Premier de la classe (rapide, technique) | Contre-proposition : posture de contre qui riposte | Remaniement : téléportation dans le dos + coup | Premier de la classe : coup final des combos plus fort |
| Retailleau | Le Gardien de l'ordre (lent, puissant) | Tolérance zéro : coup de massue qui casse la garde | Interpellation : saisie imparable, projette derrière | Fermeté : reste sonné moins longtemps |
| Glucksmann | L'Intellectuel (distance) | Plaidoyer européen : couronne d'étoiles boomerang | Ode à la joie : 3 boomerangs en éventail | Diplomate : bloquer remplit le super, spécial plus rapide |
| Tondelier | La Militante (piège, endurance) | Pousse verte : piège au sol qui étourdit | Marée verte : vague au ras du sol (à sauter) | Énergie renouvelable : récupère lentement de la vie |

- **Jauge Spécial** (violette) : se recharge en 6 s. **Jauge Super** (dorée, 0-100) : se remplit en donnant et en recevant des coups. Lancer un super = arrêt sur image + nom du super à l'écran.
- On peut enchaîner un poing / pied qui touche directement sur le spécial ou le super.

### Arènes
Lieux français reconnaissables (ex. : Assemblée nationale, plateau télé, marché, Élysée…).
Plus tard : objets cassables, objets à ramasser comme armes, zones dangereuses signalées au sol.

### Commandes
- **Clavier** : ZQSD ou flèches = bouger · **Espace = esquiver** · E = sauter · J = poing · K = pied · L = spécial · I = super · Shift = garde · Échap = pause.
  **Garder poing ou pied appuyé = coup fort.** (pareil au doigt, à la manette et à 2).
  (ZQSD car clavier AZERTY ; on acceptera aussi WASD.)
- **Mobile (paysage)** : joystick virtuel à gauche ; boutons Esquive (le plus gros), Poing, Pied, Saut, Spécial, Super, Garde à droite.
- **Manette** (Gamepad API) : stick ou croix = bouger · A = esquive · LB = saut · X = poing · Y = pied · B = spécial · RB = super · gâchettes = garde · Start = pause. Les menus se pilotent aussi à la manette.
- **2 joueurs, clavier partagé** (dispositions dans `src/input/keyboard.js`, codes physiques, étiquettes AZERTY) :
  - J1 : ZQSD · Espace esquive · E saut · F poing · G pied · H spécial · T super · R garde
  - J2 : flèches · Entrée esquive · I saut · K poing · L pied · M spécial · O super · P garde (ou pavé numérique : 0 esquive, 4 saut, 1/2/3/5/+)
  - 1 manette → J2 ; 2 manettes → une par joueur. Sur téléphone : J1 au doigt, J2 avec une manette.

## Règles satire (vrais noms)
- Le jeu est une **parodie humoristique**. Afficher un avertissement clair : « Jeu satirique, personnages caricaturés, aucun lien avec les personnes réelles ».
- Se moquer du **personnage public** (petites phrases, tics, positions politiques connues), jamais de la vie privée, de la santé, de la famille, ni d'attaques racistes, sexistes, etc.
- **Aucune photo** réelle : uniquement des caricatures créées pour le jeu.
- Traiter tous les bords politiques de façon équilibrée.
- Si le jeu devient public et populaire : faire relire par quelqu'un qui connaît le droit (droit à l'image en France).

## Techno choisie (la plus simple pour de la 3D web)

- **HTML + JavaScript** (pas de TypeScript, pour rester simple).
- **Three.js** : la bibliothèque 3D la plus utilisée sur le web (affiche l'arène, les persos, la caméra, les lumières).
- **Vite** : petit outil qui lance le jeu en local et le recharge tout seul à chaque modification. Commandes : `npm install` puis `npm run dev`.
- **Pas de moteur physique** : la physique d'un jeu de combat est simple (gravité, sol, collisions entre boîtes). On la code nous-mêmes, c'est plus fluide et plus contrôlable.
- **Boucle de jeu à pas fixe (60 fois par seconde)** : le jeu calcule toujours au même rythme, quelle que soit la vitesse de l'appareil. C'est ce qui rend les combats fluides et prépare le mode en ligne.
- **Multijoueur en ligne (à la fin)** : **PeerJS** (connexion directe entre les deux joueurs via un lien d'invitation, pas de serveur à gérer). Si besoin plus tard : petit serveur Node.js.
- **Mise en ligne** : hébergement gratuit (Netlify, Vercel ou GitHub Pages).
- **Persos 3D (plus tard)** : modèles au format `.glb` (faits dans Blender ou commandés à un artiste), chargés par Three.js.

### Lancer le jeu
- Première fois : `npm install`
- Ensuite : `npm run dev`, puis ouvrir http://localhost:5173
- Pour tester sur téléphone (même Wi-Fi) : utiliser l'adresse « Network » affichée par `npm run dev`.
- Dans la console du navigateur, `window.__game` donne accès à l'état du jeu (pour les tests).

### Mode test (retours mesurés de l'utilisateur)
- **Seulement quand on décide ensemble de faire un test** : l'utilisateur ne veut pas d'enregistrement quand il joue
  normalement. Claude donne un **protocole précis** (quoi jouer, combien de fois, ce qu'on mesure), l'utilisateur ouvre
  `http://localhost:5173/?test=1` (le numéro = le protocole), joue, puis dit « c'est fait ».
- Sans `?test` dans l'adresse, rien n'est enregistré. Marche seulement avec `npm run dev` (absent du jeu publié).
- `src/dev/playtest.js` (« boîte noire ») : chaque coup de l'ordi (départ, moment de l'appui sur Esquive, direction,
  résultat), les coups du joueur, l'endurance, les manches. **M** (ou bouton « Marquer » au doigt) = moment bizarre ou
  frustrant (on garde les 4 s d'avant). Après chaque match : difficulté 1-5, fun 1-5, un mot.
- Un fichier par match dans `logs/<session>/` (ignoré par git, ne quitte pas l'ordinateur ; sauvé par `vite.config.js`).
- Analyse : `node tools/analyse-test.mjs` (dernière session), `<session>` ou `--toutes`. Compare avec les prédictions
  des simulations (`PREDICTED`) : si l'écart est grand, recaler le joueur simulé de `tools/test-combat.mjs`.
- Les temps de réaction sont comptés en temps de **jeu** (le ralenti de l'entraînement ne les fausse pas).
- **Protocole 1, état des lieux** (valide aussi le lot 4) : PC, caméra télé, Macron, objets & dangers : non.
  3 min d'Entraînement, puis 2 matchs contre le Député, puis 2 contre le Président.
- `&joueur=nom` : quelqu'un d'autre joue (ses fichiers vont dans une session à part, `..._p2_nom`). Le rapport ajoute alors
  une partie **Découverte** : temps dans les menus, « Comment jouer » lu ou non, à quel moment chaque commande est
  trouvée (`premiers`), et ce qui n'a jamais été essayé.
- **Protocole 2, découverte** (un ami qui n'a jamais joué) : `?test=2&joueur=ami`, on ne lui explique rien ; phase libre,
  puis Entraînement 3 min, 2 matchs contre le Stagiaire, 1 contre le Député ; 3 questions à l'oral à la fin.

### Organisation du code
```
index.html
src/
  main.js          démarrage
  game/            boucle de jeu, manches, règles
  fighters/        logique d'un combattant + fiche de chaque perso (données)
  input/           clavier, tactile, manette -> mêmes « actions »
  ai/              l'ordinateur adversaire
  render/          tout ce qui est Three.js (scène, caméra, modèles)
  ui/              menus, barres de vie, chrono, boutons tactiles
  net/             multijoueur en ligne (étape finale)
public/assets/     modèles 3D, sons, images
```
Règle importante : **la logique du jeu ne dépend pas de l'affichage** (le « moteur » calcule, Three.js ne fait que dessiner). Ça simplifie le mode en ligne et l'IA.

## Plan par étapes

Chaque étape donne quelque chose de jouable à tester.

1. ✅ **Arène vide** : sol 3D, lumière, caméra. Un perso (capsule) qui marche et saute au clavier.
   Réglages du mouvement dans `TUNING` en haut de `src/fighters/fighter.js`.
2. ✅ **Deux combattants** : un 2ᵉ perso immobile (punching-ball), poing et pied, barres de vie, recul quand on touche.
   Coups réglables dans `src/fighters/moves.js` (`MOVES`, `HOLD`, `DODGE`, `COUNTER`) ; touche H = afficher les zones de frappe.
3. ✅ **Contrôles mobiles** : joystick virtuel + boutons, mode paysage, test sur téléphone.
   `src/input/touch.js` (joystick flottant + boutons) ; `src/input/input.js` fusionne clavier et tactile.
   Ajouter les boutons Garde / Spécial / Super dans `BUTTONS` quand ces actions existeront.
4. ✅ **Combat complet** : garde, combos à 3 coups, étourdissement, mise au sol, chrono 60 s, manches, écran « Victoire ».
   Réglages garde / combos dans `moves.js` (`GUARD`, `COMBO`) ; manches dans `src/game/match.js`.
   Adversaire provisoire : `src/ai/sparring.js` (immobile, riposte quand on est à portée).
5. ✅ **IA basique** : l'ordi se déplace, attaque, se protège. 3 niveaux de difficulté.
   → **Version 0.1 jouable** : 1 contre l'ordi, sur PC et mobile.
   `src/ai/bot.js` : niveaux Stagiaire / Député / Président (réglages dans `DIFFICULTIES`).
   L'IA utilise les mêmes commandes qu'un joueur (pas de triche). Écran de choix provisoire :
   `src/ui/difficultyMenu.js` (+ mode Entraînement). Les coups simultanés comptent tous les deux
   (`resolveExchange` dans `combat.js`).
   Résultats de simulation : un joueur qui tape sans se protéger bat le Stagiaire, perd contre Député et Président.
6. ✅ **Menus** : écran titre, choix du perso, choix de l'arène, pause, revanche.
   `src/ui/menus.js` (navigation clavier : flèches/ZQSD, Entrée/Espace, Échap = retour/pause).
   Persos provisoires (4 couleurs) dans `src/fighters/roster.js` → à remplacer à l'étape 7.
   3 arènes dans `src/render/arenas.js` : Hémicycle, Plateau Télé, Marché (formes simples).
7. ✅ **Personnages uniques** : 4 premiers persos avec stats, spécial, super, passif propres. Jauge spéciale et jauge super.
   Équilibrage : `src/dev/balance.js` (dans la console : `(await import('/src/dev/balance.js')).balance('medium', 40)`).
   Résultat actuel en IA « Député » : chaque perso gagne entre 44 % et 54 %. En « Président », Bardella est
   avantagé (~64 %) et Mélenchon désavantagé (~38 %) → à revoir avec de vrais joueurs.
8. ✅ **Ressenti des coups** (« game feel ») : petite pause à l'impact, tremblement de caméra, effets visuels, sons.
   Effets : `src/render/effects.js` (étincelles, anneaux, poussière). Sons : `src/audio/sound.js`, tous
   fabriqués par le code (Web Audio, aucun fichier audio), coupables dans le menu (mémorisé).
   Caméra : tremblement + zoom (super, K.O., recul si les persos sont loin) dans `scene.js`.
   Vibration du téléphone sur les coups. Pas encore de musique (à ajouter plus tard).
9. ✅ **2 joueurs sur le même écran** (clavier partagé ou manettes).
   `src/input/input.js` répartit clavier / tactile / manettes entre J1 et J2 (`setMode('solo' | 'versus')`).
   Même perso des deux côtés autorisé (J2 plus foncé, anneaux bleu / rouge sous les pieds).
   Testé avec des manettes simulées (pas encore avec une vraie manette).
10. ✅ **Style visuel définitif** : choix du style (low-poly, cartoon, etc.), vrais modèles 3D des persos et animations, arènes décorées.
    `src/render/figure.js` : figurines (squelette d'articulations, coiffures, visages, poses calculées par le code).
    `src/render/toon.js` : matériaux 3 tons + contours. `src/render/portraits.js` : portraits des cartes du menu.
    Apparence de chaque perso : champ `look` dans `characters.js`. Caméra plus proche sur petit écran.
11. ✅ **Plus de contenu** : plus de persos, arènes avec objets cassables / armes / dangers, mode tournoi.
    8 persos (équilibrés par simulation : 40-60 % de victoires en Député et Président).
    `src/game/props.js` + `src/render/propsView.js` : caisses cassables, bonus (croissant +15 PV, café = spécial,
    mégaphone = +35 super), dangers propres à chaque arène annoncés par un cercle rouge. Option « Objets & dangers »
    sur l'écran des arènes. Les bonus remplacent les « armes » prévues au départ (plus simple à lire).
    `src/game/tournament.js` : tournoi à 8 (quarts Stagiaire → demies Député → finale Président), réessai après
    défaite, trophées mémorisés.
12. ✅ **Multijoueur en ligne** : salon, lien d'invitation à partager, combat à distance.
    PeerJS (validé par l'utilisateur) : mise en relation par le service public PeerJS, puis connexion directe (WebRTC).
    `src/net/online.js` : salon (code à 5 caractères, lien `?salon=CODE`). `src/net/sync.js` : « photos » du combat.
    Modèle **hôte qui fait autorité** : l'hôte simule tout ; l'invité envoie ses commandes (60/s) et affiche les
    photos reçues (~540 octets chacune) ; effets/sons/messages rejoués via des événements (`emit` / `replayEvent`
    dans `main.js`). L'invité ressent le délai réseau sur ses propres actions (pas de prédiction).
    Pas de pause en ligne ; revanche quand les deux acceptent ; départ détecté (« au revoir » + signe de vie / 6 s).
    `loop.js` : horloge de secours (Web Worker) pour que l'hôte continue en arrière-plan (en ligne seulement) ;
    en solo, quitter l'onglet met en pause. Testé avec deux onglets via le vrai service PeerJS.
13. **Finitions** : mise en ligne, installable sur téléphone (PWA), options (volume, qualité graphique), avertissement satire.
    ✅ Options (`src/ui/settings.js` : volume, graphismes auto/haute/moyenne/basse), écran « À propos »
    (satire, vie privée, crédits). ✅ PWA : `public/manifest.webmanifest`, `public/sw.js` (marche hors
    connexion après une 1re visite, en version construite seulement), icônes dans `public/icons`
    (régénérer avec `python tools/make_icons.py`). ✅ `vite.config.js` (`base: './'`), `npm run build` → `dist/`,
    `npm run preview` pour tester la version finale. ✅ Mise en ligne auto : `.github/workflows/deploy.yml`.
    Décision : dépôt GitHub **public** + **GitHub Pages**.
    ✅ En ligne : dépôt https://github.com/AdilBHT/politobrawl — jeu https://adilbht.github.io/politobrawl/
    Chaque `git push` sur `main` republie le jeu automatiquement (onglet *Actions* du dépôt, ~30 s).
    Les commits sont signés avec l'adresse anonyme GitHub (`87835893+AdilBHT@users.noreply.github.com`,
    réglée dans `git config user.email` du projet) : ne jamais remettre l'e-mail personnel.
14. **Refonte visuelle « carnaval »** (en cours). **Le jeu utilise maintenant le style carnaval** (14d, validée le 2026-12-03).
    Le style se choisit à un seul endroit : `GAME_STYLE` dans `src/render/gameFigure.js` (`'carnaval'` ou `'toon'`).
    `look` = ancien style, `carnivalLook` = style carnaval (construit en bas de `characters.js`).
    Pages de création, seulement avec `npm run dev` (absentes du jeu publié) :
    `atelier.html` (styles, expressions, poses), `caricature.html` (photo → visage),
    `compare.html` (photo à côté de la caricature ; `?mood=angry` change l'expression ; image enregistrée
    dans `photos/_compare.png`).
    - ✅ **14a. Têtes** : matière (`render/papier.js`), tête sculptée (`head.js`), cheveux (`hair.js`), rides et
      sourcils (`faceMarks.js`), lunettes (`glasses.js`). Données dans `src/fighters/` : `faces.json` (mesuré),
      `hairstyles.js` et `facemarks.js` (réglés à l'œil).
      Mesures : MediaPipe, sur l'ordinateur ; chaque visage est comparé à la **moyenne des 8 persos**
      (`dev/facePopulation.json`), car le visage moyen de MediaPipe est faussé. Les mesures gênées par un
      sourire sont ignorées. La couleur des yeux se choisit à l'œil (impossible à mesurer sur photo).
    - ✅ **14b. Corps et démarches** : corps sculpté (`render/body.js`), posture, marche, geste d'attente
      et pose de victoire (`render/motion.js`), réglages par perso dans `src/fighters/bodies.js`. Seul le dessin change :
      zone de frappe, portée et vitesse restent les mêmes. Les jambes courtes s'étirent à l'impact du coup de pied,
      pour paraître porter aussi loin. `corps.html` = les 8 côte à côte (`?planche=coups` pour les coups), planches dans
      `photos/_corps.png` et `_coups.png`. Garder le réglage `sink` petit : sinon la tête monte et descend trop en marchant.
    - ✅ **14c. Alléger les figurines** (validée le 2026-12-03 ; **reste à tester sur un vrai téléphone**) : en moyenne, 78 000 → 43 000
      triangles, construction 132 → 52 ms, image 4,7 → environ 3 ms (2 persos en gros plan, 1920 × 1080, sur le PC ; ancien style :
      11 000, 4 ms, 1,7 ms). Mesures : `perf.html` (marche aussi sur téléphone).
      - Les triangles sont serrés sur le visage et espacés derrière le crâne (`columnAngle` dans `head.js`).
      - Le hasard du papier est lu dans un bloc 3D préparé une fois (`noiseBlock` dans `papier.js`) au lieu d'être recalculé pour
        chaque pixel. En qualité « basse » : papier simplifié (`setPaperDetail`).
      - 70 % du temps de construction venait de `findGuardSpots` : il ignore maintenant les contours, garde son résultat en
        mémoire, et n'est pas calculé pour les portraits (`still`). Les portraits sont préparés un par un après le menu.
    - ✅ **14d. Style carnaval dans le jeu** (validée le 2026-12-03) : combats, portraits, étoiles, aura, perso au sol (`fig.lying`).
      Aucune règle du combat n'a changé. Caméra épaule : tout près, elle glisse plus sur le côté (`near.side` 1 → 1,9, soit
      55° au lieu de 47°), sinon les grosses têtes cachaient la tête ou le bras armé de l'adversaire (92 problèmes sur 2 180
      situations). L'ancien test utilisait l'ancienne taille de tête et ne voyait rien : **si les têtes changent de taille,
      mettre à jour `SIZES` dans `tools/test-combat.mjs`**. Contre un mur, la caméra est bloquée et peut cacher une
      partie de l'adversaire.
    - **14e. Arènes et interface assorties** (faite, **à tester et valider par l'utilisateur**). Le même réglage `GAME_STYLE`
      choisit les arènes et l'interface ; `'toon'` remet les anciennes (`src/render/arenas/toon.js`).
      - **Le Marché est retiré du jeu pour l'instant** (2026-12-04, demande de l'utilisateur, « juste pour alléger le jeu » ;
        il pourra revenir). Son fichier est gardé mais n'est plus chargé (absent du jeu publié). Pour le remettre : voir le
        commentaire au-dessus de `ARENAS` dans `src/render/arenas.js`. On peut encore le voir dans `decors.html?arene=marche`.
      - Arènes : `src/render/arenas/marche.js` (place de village : mairie, église, façades et boutiques, étals avec ardoises
        drôles, terrasse, fontaine, panneaux électoraux avec les 8 persos sur le même modèle, pigeons qui s'envolent),
        `hemicycle.js` (gradins en fer à cheval avec députés, tribune, perchoir, tapisserie, verrière, lustres, feuilles qui
        volent), `plateau.js` (mur d'écrans, bandeau d'infos, public sur gradins, caméras qui suivent le combat, projecteurs).
        Décor sur 360° (la caméra épaule regarde partout) ; le public reste à plus de 12,6 m du centre.
      - Outils communs : `arenas/kit.js` (pièces, panneaux peints sur une seule image, `bake()` qui fusionne tout en
        quelques objets avec contour et léger tremblé « fait main »), `arenas/crowd.js` (public en santons à grosse tête,
        ~19 objets pour toute la foule : regarde le combat, applaudit, saute quand ça cogne). Habillés comme de vrais
        gens (demande de l'utilisateur, « on dirait qu'ils ont tous des gels ») : veste ou haut, pantalon sobre (ou jupe),
        chaussures, mains ; un haut sombre = le plus souvent un costume (chemise, cravate, pantalon assorti). Par personne :
        `suit`, `skirt`, `trousers`, `sit` (assis, y = hauteur du siège) ; par arène : `formal`, `skirts`. Les jambes ne
        sont recalculées que quand la personne saute (~1,2 ms par image pour 400 spectateurs sur le PC). Ambiance : `scene.updateDecor()`,
        l'excitation monte avec `shake()`. Matières papier `decor`, `cardboard`, `drape` dans `papier.js`.
      - Atelier (dev) : `decors.html?arene=marche|hemicycle|plateau|salon|elysee|metro` (`&style=toon` = ancien, `&vue=libre` = souris) →
        planche de 9 vues dans `photos/_decors<arène>.png`, avec triangles et temps d'affichage.
      - Mesures (PC, 1920 × 918) : environ 200-240 k triangles par décor, 4,4 à 5,2 ms par image avec les 2 persos.
        **Reste à tester sur un vrai téléphone.**
      - Interface : `src/ui/carnaval.css` (tout sous `body.carnaval`) + `src/ui/carnival.js` (lettres du titre collées une
        par une, filtres SVG « bords peints »). Boutons en carton peint découpé, cartes et fiches en papier avec ruban adhésif,
        barres de vie en bandes de papier, chrono en médaille de carton, boutons tactiles en disques peints.
    - **14f. Nouvelles arènes** (demandées par l'utilisateur, **une par une**, chacune testée avant la suivante) :
      Salon de l'Agriculture → Perron de l'Élysée (danger : nuée de photographes qui éblouit) → quai de métro
      « Assemblée nationale » (danger : la rame qui passe au bord). **Le 14 Juillet est abandonné** (2026-12-04 : l'utilisateur
      ne veut plus ajouter d'arène). Seulement en style carnaval (pas de version `'toon'`).
      - **Salon de l'Agriculture** (fait, **à tester et valider**) : `src/render/arenas/salon.js`. Ring en paille, stalles de
        vaches qui suivent le combat des yeux, mascotte géante, moutons, cochons, poules, tracteur sur plateau tournant, stands
        des régions, hall en tôle. ~260 k triangles, 3 à 9 ms par image sur le PC. `instanced()` (`kit.js`) : un modèle répété
        en InstancedMesh, pour animer les têtes des bêtes.
      - **Danger « charge »** : le taureau échappé traverse l'arène sur une bande signalée en rouge (flèches), au lieu d'un
        cercle. `CHARGE`, `chargeProgress`, `hazardEscape` dans `props.js` ; dessin dans `propsView.js` ; l'ordi fuit sur le
        côté (`hazardEscape`). Envoyé en ligne (`sync.js`), d'où `PREFIX` passé à `v4`. Son `moo`.
      - Salon **validé** par l'utilisateur le 2026-12-03 (« ça va »), pas encore commité.
      - **Perron de l'Élysée** (fait, **à tester et valider**) : `src/render/arenas/elysee.js`. Cour d'honneur en gravier, tapis
        rouge du portail au perron, cordons de velours. Façade (colonnes, fronton « RF », marquise de verre), ministres sur le
        perron (photo de famille), Garde républicaine, huissier, espace presse (caméras, escabeaux, flashs pendant le combat),
        voitures officielles, orangers, portail sur la rue, toits de Paris et tour Eiffel au loin. `flag` et `waveFlags`
        sont dans `kit.js`.
      - **Danger « flash »** (la meute de photographes) : cercle rouge, les photographes accourent au bord le plus proche
        (gauche, droite ou fond), puis la salve 1,5 s après : ébloui = étourdi 0,9 s, 3 de dégâts, sans chute. **En garde
        (les poings devant les yeux), on est protégé** (« PAS DE PHOTO ! »), en l'air aussi. `FLASH` et `FLASH_HIT` dans
        `props.js`, dessin `buildFlash` / `updateFlash` dans `propsView.js` (tout se déduit de la position et du temps :
        rien de plus en ligne que le type, code 2 dans `sync.js`). Son `paparazzi`, effet `flash`.
      - Élysée **validé** par l'utilisateur le 2026-12-03 (« Looks good, next »), pas encore commité.
      - **Quai du métro « Assemblée nationale »** (fait, **validé** le 2026-12-04 : « Ouais ») : `src/render/arenas/metro.js`. Voûte de
        carreaux blancs biseautés (`vaultGeometry`), quai en damier, bord du quai au fond de l'arène (z = -10,9), deux voies,
        quai d'en face avec plaques émaillées, affiches qui se moquent de la politique **en général** (promesses, sondages,
        langue de bois…), sièges colorés, couloirs de sortie peints, écrans « prochain train », plan, accordéoniste. Une rame
        du décor s'arrête sur la voie d'en face toutes les 24 s. Plan de la station : `STATION`. **La voûte doit rester
        grande** : la caméra télé recule jusqu'à ~20 m vers l'avant et monte à ~7,8 m (zoom 1,25), d'où le mur de devant à 24 m.
      - **Danger « train »** : la bande le long du bord du quai s'allume (flèches = sens de la rame), les phares grandissent au
        fond du tunnel, puis la rame passe sans s'arrêter ; son souffle renverse ceux qui sont dans la bande et les pousse
        **vers le quai** (jamais vers les voies). Même mécanique que le taureau (`TRAIN`, `LANES` dans `props.js`) ; l'ordi
        s'éloigne toujours du bord. Code 3 dans `sync.js`. Son `metro` (le bruit peut maintenant durer plus d'1 s et monter
        doucement : `attack`). Sur téléphone, la rame passe en partie derrière les barres de vie (la bande rouge reste visible).
    Garde, esquives et coups forts des deux styles : voir l'étape 15. Planche des coups en style dessin animé :
    `corps.html?planche=coups&style=toon`.
    **Photos** : dans `photos/`, ignoré par git. Ne jamais les publier (dépôt public). Licences libres seulement.
15. **Refonte du combat, façon boxe** (en cours ; le lot 1 est passé avant 14c). Demande : de vraies esquives qui ont
    une vraie valeur, une garde avec les mains, un jeu plus riche.
    - ✅ **Lot 1, le cœur** (validé le 2026-12-01 ; l'utilisateur trouve le jeu **plus fun**) : coups rapides / coups forts, esquives, contres, garde avec les
      poings, face à face, caméra plus proche. La 1ʳᵉ version (garde + direction, 0,4 s pour réagir) a été
      **refusée : l'utilisateur n'avait réussi aucune esquive**. **On ne valide que s'il réussit facilement ses esquives.**
      Les touches lui vont ; le cercle et les lueurs lui déplaisaient, ils ont été retirés.
      Règles dans `fighter.js` et `combat.js` (`dodgeCue` = quand appuyer), poses dans `src/render/fightPoses.js`
      (`punchKeys`, `kickKeys` : les coups forts sont des courbes douces entre des poses clés).
      - **Entraînement sans fin** (pas de chrono, la vie remonte, ni objets ni dangers) : `src/ai/sparring.js` s'approche et ne donne que des
        coups forts au début. `src/ui/coach.js` suit le joueur : 6 vitesses, les 3 dernières sont celles du Stagiaire, du Député et du Président (3 réussites = plus vite, un raté enlève un
        point, 2 ratés d'affilée = plus lent), « trop tôt / trop tard », et la flèche à tenir à partir de la vitesse 3.
        Le temps ralentit seulement pendant que le coup arrive (`timeScale` dans `loop.js`).
      - **Ordi** (`bot.js`) : beaucoup de coups forts, armés à mi-distance ou après un pas en arrière (on les voit venir).
      - Direction : `trackPush` (`fighter.js`) la calcule selon la place de l'adversaire **au début du coup fort**.
        Sans ça, tenir la flèche fait courir le perso, et « sur le côté » devient « à l'opposé » (80 contres ratés sur 96).
      - Pièges : dans `figure.js`, le bras `R` (side = +1) est le bras **gauche** du perso. L'élan d'un coup fort
        s'arrête au contact, sinon l'adversaire pousse le joueur jusqu'au mur.
      - En ligne : changer le numéro dans `PREFIX` (`net/online.js`) quand les règles changent, pour que deux
        versions publiées différentes ne se rencontrent pas.
      - Tests : `node tools/test-combat.mjs`. **Toujours imiter un vrai joueur** (il réagit 0,3 à 0,5 s après le signal
        et tient la direction longtemps), pas seulement un appui parfait. **Mesure réelle** : avec 0,7 s, l'utilisateur réussissait environ 1 esquive sur 3
        contre le Député, comme un joueur simulé qui appuie en ~0,46 s. Le Député a été réglé pour que ce joueur
        en réussisse un peu plus d'1 sur 2 (56 %). Simulations : 38-60 % de victoires par perso
        (Député et Président). Taper sans arrêt gagne environ 50 % des matchs contre le Président ; en esquivant aussi
        les coups forts, plus de 90 % (joueur simulé très régulier) : à revoir au lot 4.
    - ✅ **Lot 2, la stratégie** (2ᵉ version, validée le 2026-12-01) : endurance, usure de la garde (règles ci-dessus). Retour sur la
      1ʳᵉ version : coup de pied fort **saccadé**, charge **trop longue** (il esquivait avant que ça marche), feintes à revoir.
      Corrigé : mouvements continus, charge courte sans temps mort, feintes désactivées. Ne plus faire de longue pose
      figée. L'affichage suit aussi les images intermédiaires (`prevFrame`), pour les écrans rapides et le ralenti.
      Ordi (`bot.js`) : il souffle quand il est fatigué (`rest`), recule face à quelqu'un qui tape sans arrêt pour le
      laisser s'épuiser (`patience`), et, si on réactive les feintes, feinte surtout **ceux qui esquivent
      souvent** (`feint`, `dodgeHabit`).
      Pièges : pendant un coup fort, l'ordi ne doit jamais se mettre en garde par hasard (cela annule son coup :
      il perdait 3 coups forts sur 4). Feinter quelqu'un qui n'esquive jamais rend l'ordi plus faible.
      Simulations : 44-59 % de victoires par perso ; taper sans arrêt gagne ~33 % contre le Président et ~41 % contre
      le Député ; rester en garde ne gagne jamais. Un joueur simulé comme l'utilisateur (0,46 s) esquive ~65 % des coups
      forts du Député, ~82 % du Stagiaire et ~37 % du Président.
    - ✅ **Lot 3, caméra, réactions aux coups et coups de pied variés** (validé le 2026-12-01). **Décision : on garde les deux caméras**
      (l'utilisateur aime les deux), télé et épaule (touche C en combat, ou bouton « Caméra » dans Pause et Options ; réglage
      mémorisé, « télé » par défaut). À 2 sur le même écran : toujours la caméra télé.
      - Calculs dans `src/render/cameraMath.js` (sans affichage, donc testables), mélange des deux caméras dans `scene.js`.
        Avec la caméra épaule, **haut = vers l'adversaire**. `followView` (`main.js`) convertit les commandes **avant** le
        moteur (et avant l'envoi en ligne) : les règles ne changent pas. Les flèches du coach suivent aussi la caméra.
      - Pièges : les commandes visent l'adversaire (`controlYaw`) et non la caméra, qui tourne en retard, sinon
        tourner autour de lui nous en éloigne (de 2 m à 4,8 m). Tout près, la caméra glisse sur le côté (`near`), sinon on cache
        40 % de l'adversaire et un de ses bras. La monter n'aide pas.
      - Réactions (seulement si le coup touche vraiment) : tête qui part dans le sens du coup, corps plié ou jambes qui cèdent
        (`bodyReaction` dans `combat.js`, `poseReaction` dans `fightPoses.js`), plus fortes si le coup fait plus de dégâts. La caméra épaule
        penche un peu quand on est touché. Planche : `corps.html?planche=coups`.
      - **Coups de pied variés** (demande de l'utilisateur) : `KICK_STYLES` (`moves.js`). Rapide : direct, bas, retourné. Fort :
        circulaire, retourné, sauté. Jambe gauche ou droite, jamais deux fois de suite le même geste, et le coup final d'un combo
        au pied est toujours un retourné (`pickKick`, `fighter.js`). Gestes : `KICK_KEYS` et `poseKick` (`fightPoses.js`) ;
        `fig.turn` = de combien le corps tourne, appliqué par `fighterView.js`. **Seul le dessin change** (mêmes règles, même esquive) :
        384 matchs rejoués avec les mêmes tirages donnent exactement les mêmes résultats qu'au lot 2.
      - **Décision : on garde pour l'instant** le coup fort qui encaisse les coups rapides (`toughFrom`), sans changer ni la
        règle ni l'affichage. L'utilisateur se demandait si c'était normal. Sans cette règle, taper sans arrêt gagne 97 % des matchs simulés contre le Député et 89 % contre le
        Président (au lieu de 38 % et 34 %) ; protégé à partir de l'image 10 au lieu de 6 : 64 % et 57 %. Ce qui trompe : `poseReaction`
        fait quand même bouger sa tête quand il encaisse. Piste s'il en reparle : mieux le montrer (tête qui ne bouge plus, son
        plus sourd), sans effet lumineux.
      - **Fissures du papier mâché** (validées le 2026-12-03) : plus un perso a perdu de vie, plus sa tête se
        fissure ; vers la fin, des éclats de peinture laissent voir le papier journal. C'est la matière qui s'abîme, rien n'est posé
        par-dessus. `src/render/cracks.js` (`crackAmount`, `addCracks`), appliqué par `fighterView.js` à partir de la vie : marche
        aussi en ligne, sans rien envoyer de plus. Rien en dessous de 12 % de vie perdue, au plus vers 90 % ; au plus, 2 bords sur 3
        seulement, pour qu'on **reconnaisse toujours le perso**. Se répare en douceur à la manche suivante. Pas dans l'ancien style.
        Planche : `corps.html?planche=coups` (lignes « Fissures »). Pas plus lent à l'affichage (mesuré sur le PC).
      K.O. compté : idée à décider.
    - ✅ **Lot 4, défense et ordi** (validé le 2026-12-03, après le protocole de test 1).
      - **Un style de défense par perso** (`defense` dans `characters.js`, valeurs normales dans `DEFAULT_DEFENSE`). C'est
        toujours un **bonus**, sans nouvelle touche, et **le temps pour esquiver est le même pour tous** (garanti par les tests) :
        Macron « Contre-pied » (une parade parfaite donne un contre) · Le Pen « Le mur » (bloquer coûte 25 % de moins) ·
        Mélenchon « Répartie » (esquiver recharge 20 % du spécial) · Bardella « Rebond » (agit plus vite après une esquive) ·
        Attal « Bien préparé » (plus de temps pour contrer, contres +15 %) · Retailleau « Garde de fer » (un coup fort bloqué
        n'enlève pas de vie) · Glucksmann « Second souffle » (esquiver rend 12 d'endurance) · Tondelier « Économe » (une
        esquive ratée coûte moitié moins). La position des poings en garde change aussi (`defense.guard`, affichage seulement).
      - **Ordi** (`bot.js`) : `stand` = attaqué de près, il riposte parfois au lieu de reculer sans se protéger ; `learn` = il
        pare plus souvent quelqu'un qui commence toujours par des coups rapides (un coup fort le fait douter : il faut varier).
        Rien de plus pour le Stagiaire, un peu pour le Député, plus pour le Président.
      - **Bug corrigé** : l'ordi décidait de parer, puis sa décision suivante annulait sa parade avant l'impact (Président : 3 % de
        parades au lieu de 35 %). Il s'y tient maintenant, donc ses chances de parade ont été **beaucoup baissées** :
        avec les anciennes, un joueur comme l'utilisateur ne gagnait plus que 4 % des matchs contre le Président.
      - Essayé puis retiré, car sans effet mesurable : moins de coups forts face à quelqu'un qui les esquive, punir les esquives
        ratées, rester hors de portée. Surtout, l'ordi se faisait toucher **en reculant à portée, sans se protéger**.
      - Simulations, avant → après le lot 4 (victoires du joueur simulé) : comme l'utilisateur, Stagiaire 100 → 100 %,
        Député 83 → 77 %, Président 37 → 26 % ; taper sans arrêt, Député 45 → 41 %, Président 31 → 20 % ; joueur très régulier
        (esquive et contre), Député 99 → 98 %, Président 94 → 86 %. Persos : 43-56 % de victoires (100 matchs par paire).
      - À savoir : sur téléphone, la fiche du perso est sous les cartes, et toucher une carte choisit tout de suite le perso.
        On ne peut donc pas lire chaque fiche avant de choisir (ce n'est pas nouveau).
16. **Classement mondial des persos** (en cours, demandé le 2026-12-04). Chaque victoire rapporte des **voix** au perso joué,
    additionnées pour tous les joueurs du monde. Décisions de l'utilisateur :
    - **Seulement des voix en plus** : le perdant ne perd rien (un -1 pousserait à jouer *contre* une personne réelle). Les
      défaites sont comptées à part, pour afficher le **% de victoires**.
    - **Seulement les vrais matchs** (match complet) : contre le Député = 1 voix, le Président = 2, un humain en ligne = 3.
      Rien pour le Stagiaire, l'Entraînement ni le 2 joueurs sur le même écran. Le tournoi suit la même règle.
    - **Semaine + total** : écran principal = la semaine en cours (remise à zéro le lundi à 0 h, heure de Paris, « l'élu de la
      semaine »), onglet = total depuis le début + élus des semaines passées.
    - Le classement est forcément en ligne (un compteur partagé), mais les combats peuvent rester en solo.
    - **Triche** : impossible à empêcher à 100 % (le jeu tourne chez le joueur). On la limite : plafond par appareil et par
      adresse IP (brouillée, jamais gardée en clair), un match en ligne ne compte que si **les deux joueurs** envoient le même résultat.
    - **Fait** (2026-12-04, **à tester et valider**, pas encore en ligne) :
      - Serveur : `server/worker.js` (Cloudflare Workers + base D1 ; `GET /classement`, `POST /voix`), `server/schema.sql`,
        `server/wrangler.toml`, mode d'emploi de la mise en ligne dans `server/README.md`. Pendant `npm run dev`, le même
        code tourne sur l'ordinateur à `/__classement` (`server/d1-local.mjs` imite D1 avec le SQLite de Node ; voix dans
        `server/.local/`, ignoré par git). Tests : `node tools/test-classement.mjs`.
      - Jeu : `src/net/classement.js` (envoi, voix gardées sans connexion puis renvoyées, « tes voix » sur l'appareil).
        `ADRESSE_EN_LIGNE` = adresse du serveur en ligne (vide = bouton « Classement » caché dans le jeu publié).
        Fin de match : `countVotes` (`main.js`) ; en ligne, l'hôte tire un numéro de match (`cle`) envoyé
        à l'invité avec `start`, et les deux l'envoient au serveur.
      - Écrans (`menus.js`, `index.html`) : bouton « Classement » sur l'écran titre (avec qui est en tête), écran
        « Classement des voix » (onglets « Cette semaine » / « Depuis le début », % de victoires, élus passés, « Tu as
        apporté… »), ligne « +2 voix pour Attal ! 4ᵉ cette semaine, à 3 voix de… » après le match et dans le tableau du tournoi.
        Page « À propos » : ce qui est envoyé. Sur téléphone à l'horizontale : écran titre et classement sur deux colonnes.
      - ✅ **Serveur en ligne** (2026-12-07) : https://politobrawl-classement.politobrawl.workers.dev (compte Cloudflare de
        l'utilisateur, sous-domaine `politobrawl.workers.dev`, base D1 `politobrawl`, secret `SEL` en place). Republier le
        serveur après une modification de `worker.js` : `npx wrangler deploy` dans `server/` (déjà connecté sur ce PC).
        Ne jamais envoyer de fausses voix au serveur en ligne : pour tester, utiliser `npm run dev` (serveur local).
    - **Mettre le classement en avant dès l'écran titre** (demandé le 2026-12-04, présidentielle en vue), **sans qu'il
      devienne tout le jeu** : l'utilisateur veut garder de la place pour d'autres idées (ex. un **mode Carrière** : partir petit
      politicien et monter). Maquette 2 validée, puis **branchée dans le jeu** (2026-12-04, **à tester et valider**).
      La maquette reste dans `soiree.html` (dev seulement).
      - Écran titre (`#screen-title.home`, `menus.js` : `renderHome`, `renderUne`, `renderTicker`) : Plateau Télé en 3D avec
        le perso « du moment » à gauche (`src/render/menuStage.js` : figurine, confettis, caméra décalée par `setViewOffset`),
        gros bouton **Jouer** (ouvre `#screen-modes` : Contre l'ordi, Tournoi, Entraînement, Carrière grisée « Bientôt »),
        « À deux », « En ligne », icônes « ? » et Options, bandeau « en direct » (classement, trophées, astuces).
      - Le perso du moment = **l'élu de la semaine passée** (`lastElected` : `elus[0]` si c'est bien la semaine d'avant), en
        pose de victoire avec écharpe tricolore ; sinon les 8 passent à tour de rôle. Le plateau s'efface pendant le choix du
        perso, de l'arène et en match (`setStage` dans `main.js`, `fighterView.setVisible`).
      - Case **« À la une »** : UN sujet. Classement ouvert = podium de la semaine, compte à rebours, duel serré, « Voir le
        classement » ; classement fermé (jeu publié tant que le serveur n'est pas en ligne) = le tournoi et ses trophées.
      - Écrans « sur le côté » (`.overlay.side` : Jouer, adversaire, classement, en ligne, options) : panneau en papier à
        droite, le perso reste visible. Les grands écrans (2 joueurs, comment jouer, tournoi…) restent au centre.
      - Classement (`#screen-ranking`, `renderRanking`) : « Cette semaine » = barres qui montent, « Depuis le début » = liste.
      - **Dévoilement du lundi** : au 1er lancement après lundi 0 h, « Les résultats sont tombés ! » (résultats de la semaine
        passée, le 1er en dernier, averse de confettis). Mémorisé dans `politobrawl.resultatsVus` ; jamais au tout 1er
        lancement, ni avec `?salon` ou `?test`. Le serveur renvoie pour cela `semaineDerniere` (`server/worker.js`).
      - Dev seulement (fausses voix, `src/dev/fakeClassement.js`) : `?demo=classement`, `?demo=lundi` (dévoilement forcé),
        `?demo=vide` (personne n'a voté cette semaine), `?demo=ferme` (comme le jeu publié, classement fermé).
      - Règles : jamais « sondage » ni « intentions de vote » (mention « classement du jeu, pas un sondage », toujours
        visible) ; même mise en scène pour tous ; idée à décider : figer le classement le week-end du vote.
      - Navigation au clavier : flèches = bouton suivant / précédent (comme les autres menus, pas en grille).
17. **Mise en scène** (en cours, demandée le 2026-12-04 après comparaison avec le jeu italien : ses menus, l'entrée des
    persos, la façon de se tenir). Pistes listées : A posture, B lumière et ciel, C caméra, D entrée des persos avant le
    combat, E écran de choix « VS », F silhouette (mains, chaussures), G visages plus vivants, H bulles BD à l'impact.
    L'utilisateur a choisi **A + C** d'abord. Seul le dessin change : aucune règle du combat.
    - **A. Posture face à face** (faite, **à tester et valider**) : près de l'adversaire (`f.locked`), garde de boxeur (pied
      gauche devant, genoux fléchis, épaule tournée vers lui, poings au menton, petit rebond), y compris en marchant ; plus de
      geste d'attente (bras croisés…) dans ce cas. `poseStance` et `DEFAULT_FIGHT` (`fightPoses.js`), appelé par `poseBody`
      (`motion.js`) ; réglages par perso : `fight` dans `bodies.js`. Les poings restent **écartés et sous le visage**, pour ne
      pas confondre avec la garde (bouton), où ils couvrent le visage. Planches : lignes « Face à face » de `corps.html`
      et `corps.html?planche=coups`.
    - **C. Caméra télé** (faite, **à tester et valider**) : plus proche et plus basse (17° au lieu de 26°), elle monte
      toute seule jusqu'à 34° quand l'un passe derrière l'autre (`TV`, `tvPose`, `tvRaise` dans `cameraMath.js`). Têtes
      cachées à plus de 50 % (de près) : 270 situations avant, 143 après ; persos ~12 % plus gros ; aucune tête hors de
      l'image (test « caméra télé » dans `tools/test-combat.mjs`). Elle suit 75 % du mouvement vers l'avant (60 % avant :
      celui de devant sortait de l'image) et ne recule jamais au-delà de z = 17 m. Comparaison : `photos/_camcompare.png`.
