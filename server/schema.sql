-- Tables du classement mondial (le serveur les crée aussi tout seul au premier appel).
-- Une fois en ligne : npx wrangler d1 execute politobrawl --remote --file server/schema.sql

CREATE TABLE IF NOT EXISTS scores (
  semaine TEXT NOT NULL, perso TEXT NOT NULL,
  voix INTEGER NOT NULL DEFAULT 0, victoires INTEGER NOT NULL DEFAULT 0, defaites INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (semaine, perso));
CREATE TABLE IF NOT EXISTS envois (appareil TEXT NOT NULL, adresse TEXT NOT NULL, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS envois_appareil ON envois (appareil, t);
CREATE INDEX IF NOT EXISTS envois_adresse ON envois (adresse, t);
CREATE TABLE IF NOT EXISTS en_attente (
  cle TEXT NOT NULL, appareil TEXT NOT NULL, perso TEXT NOT NULL, gagne INTEGER NOT NULL, t INTEGER NOT NULL,
  PRIMARY KEY (cle, appareil));
