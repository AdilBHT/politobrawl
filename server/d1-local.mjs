// Fait tourner le compteur de voix (server/worker.js) sur l'ordinateur, sans Cloudflare.
//
// Cloudflare fournit au serveur une base de données « D1 » (du SQLite). Ici, on imite les
// quelques fonctions utilisées avec le SQLite intégré à Node (node:sqlite), pour que le
// MÊME code serve en local (npm run dev, tests) et une fois en ligne.

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// fichier = chemin du fichier de la base, ou ':memory:' (tout s'efface à la fin : pour les tests)
export function localD1(fichier = ':memory:') {
  if (fichier !== ':memory:') fs.mkdirSync(path.dirname(fichier), { recursive: true });
  const db = new DatabaseSync(fichier);
  const statement = (sql, args = []) => ({
    bind: (...valeurs) => statement(sql, valeurs),
    async run() {
      const r = db.prepare(sql).run(...args);
      return { success: true, meta: { changes: r.changes } };
    },
    async all() {
      return { success: true, results: db.prepare(sql).all(...args).map((r) => ({ ...r })) };
    },
    async first() {
      const r = db.prepare(sql).get(...args);
      return r ? { ...r } : null;
    },
  });
  return {
    prepare: (sql) => statement(sql),
    // Comme D1 : tout passe, ou rien (transaction)
    async batch(liste) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of liste) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close(),
  };
}
