// Réglages de Vite (l'outil qui lance et prépare le jeu).
import { defineConfig } from 'vite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const FACES_FILE = fileURLToPath(new URL('./src/fighters/faces.json', import.meta.url));
const POPULATION_FILE = fileURLToPath(new URL('./src/dev/facePopulation.json', import.meta.url));
const same = (a, b) => a.replace(/\\/g, '/') === b.replace(/\\/g, '/');

// Atelier caricature (caricature.html) : bouton « Enregistrer » → écrit le visage
// d'un perso dans src/fighters/faces.json, et ses mesures brutes dans
// src/dev/facePopulation.json (le groupe de comparaison). Seulement pendant `npm run dev`
// (n'existe pas dans le jeu publié).
function atelierSave() {
  return {
    name: 'atelier-save',
    apply: 'serve',
    // Pas de rechargement automatique quand faces.json change (l'atelier perdrait
    // ses photos) : on recharge le jeu à la main pour voir le nouveau visage.
    handleHotUpdate({ file }) {
      if (same(file, FACES_FILE) || same(file, POPULATION_FILE)) return [];
    },
    configureServer(server) {
      // Planches (compare.html, corps.html) → photos/_compare.png, photos/_corps.png
      // (dossier ignoré par git)
      server.middlewares.use('/__atelier/snapshot', async (req, res) => {
        try {
          if (req.method !== 'POST') throw new Error('POST seulement');
          let body = '';
          for await (const chunk of req) body += chunk;
          const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body);
          if (!m) throw new Error('image PNG attendue');
          const dir = fileURLToPath(new URL('./photos/', import.meta.url));
          fs.mkdirSync(dir, { recursive: true });
          const name = new URL(req.url, 'http://localhost').searchParams.get('nom') ?? 'compare';
          if (!/^[a-z]{2,20}$/.test(name)) throw new Error('nom invalide');
          fs.writeFileSync(`${dir}_${name}.png`, Buffer.from(m[1], 'base64'));
          res.end('{"ok":true}');
        } catch (e) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
      server.middlewares.use('/__atelier/face', async (req, res) => {
        try {
          if (req.method !== 'POST') throw new Error('POST seulement');
          let body = '';
          for await (const chunk of req) body += chunk;
          const { id, face, measures } = JSON.parse(body);
          if (!/^[a-z]{2,20}$/.test(id) || typeof face !== 'object') throw new Error('données invalides');
          // Mesures brutes (groupe de comparaison)
          if (measures && typeof measures.raw === 'object') {
            const pop = JSON.parse(fs.readFileSync(POPULATION_FILE, 'utf8'));
            const raw = {};
            for (const [k, v] of Object.entries(measures.raw)) if (/^[a-zA-Z]{2,20}$/.test(k) && Number.isFinite(v)) raw[k] = Math.round(v * 1e5) / 1e5;
            const skip = (measures.skip ?? []).filter((k) => /^[a-zA-Z]{2,20}$/.test(k));
            pop[id] = { raw, skip, photos: Number(measures.photos) || 1 };
            fs.writeFileSync(POPULATION_FILE, JSON.stringify(pop, null, 2) + '\n');
          }
          const clean = {};
          for (const [k, v] of Object.entries(face)) {
            if (/^[a-zA-Z]{2,20}$/.test(k) && Number.isFinite(v) && v !== 0) clean[k] = Math.round(v * 100) / 100;
          }
          const all = JSON.parse(fs.readFileSync(FACES_FILE, 'utf8'));
          all[id] = clean;
          fs.writeFileSync(FACES_FILE, JSON.stringify(all, null, 2) + '\n');
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        } catch (e) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
    },
  };
}

// Mode test (?test dans l'adresse, voir src/dev/playtest.js) : chaque match joué pendant un
// protocole de test est enregistré dans logs/<session>/<match>.json (dossier ignoré par git).
// Seulement pendant `npm run dev`, et seulement depuis le jeu : rien ne part sur Internet.
function playtestSave() {
  return {
    name: 'playtest-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__playtest/save', async (req, res) => {
        try {
          if (req.method !== 'POST') throw new Error('POST seulement');
          const q = new URL(req.url, 'http://localhost').searchParams;
          const session = q.get('session') ?? '';
          const name = q.get('nom') ?? '';
          if (!/^[\w-]{4,40}$/.test(session) || !/^[\w-]{4,60}$/.test(name)) throw new Error('nom invalide');
          let body = '';
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 20e6) throw new Error('trop gros');
          }
          const data = JSON.parse(body); // (vérifie que c'est bien du JSON)
          const dir = fileURLToPath(new URL(`./logs/${session}/`, import.meta.url));
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(`${dir}${name}.json`, JSON.stringify(data));
          res.setHeader('Content-Type', 'application/json');
          res.end('{"ok":true}');
        } catch (e) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
    },
  };
}

// Classement mondial (étape 16) : pendant `npm run dev`, le compteur de voix tourne sur cet
// ordinateur, à l'adresse /__classement (même code que le serveur en ligne : server/worker.js).
// Les voix sont gardées dans server/.local/classement.sqlite (ignoré par git).
function classementLocal() {
  return {
    name: 'classement-local',
    apply: 'serve',
    async configureServer(server) {
      const { default: worker } = await import('./server/worker.js');
      const { localD1 } = await import('./server/d1-local.mjs');
      const env = { DB: localD1(fileURLToPath(new URL('./server/.local/classement.sqlite', import.meta.url))), SEL: 'local' };
      server.middlewares.use('/__classement', async (req, res) => {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 10_000) break;
        }
        const request = new Request(`http://localhost/__classement${req.url}`, {
          method: req.method,
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': req.socket.remoteAddress ?? '' },
          body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
        });
        const response = await worker.fetch(request, env, null);
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await response.text());
      });
    },
  };
}

export default defineConfig({
  // Chemins relatifs : le jeu marche à la racine d'un site comme dans un sous-dossier
  // (GitHub Pages met le jeu dans https://pseudo.github.io/politobrawl/).
  base: './',
  plugins: [atelierSave(), playtestSave(), classementLocal()],
  // (un match enregistré ne doit pas recharger la page)
  server: { watch: { ignored: ['**/logs/**'] } },
  build: {
    // Three.js est un gros morceau : on évite l'avertissement de taille
    chunkSizeWarningLimit: 1200,
  },
});
