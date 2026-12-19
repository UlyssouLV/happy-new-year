import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "./config";

/** Une entrée par évolution du schéma, jamais modifiée après une livraison : on en ajoute une autre. */
const MIGRATIONS = [
  `
  CREATE TABLE sessions (
    empreinte TEXT PRIMARY KEY,
    expire_le TEXT NOT NULL
  );
  CREATE TABLE essais_connexion (
    adresse TEXT NOT NULL,
    essaye_le TEXT NOT NULL
  );
  CREATE TABLE amis (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prenom TEXT NOT NULL,
    numero TEXT NOT NULL,
    jeton TEXT NOT NULL UNIQUE
  );
  -- Le texte de travail. Chaque modification augmente la révision.
  CREATE TABLE lettres (
    ami_id INTEGER PRIMARY KEY REFERENCES amis(id) ON DELETE CASCADE,
    texte TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 0
  );
  -- La copie figée par la validation : la seule chose que l'ami puisse voir.
  CREATE TABLE copies_validees (
    ami_id INTEGER PRIMARY KEY REFERENCES amis(id) ON DELETE CASCADE,
    texte TEXT NOT NULL,
    revision INTEGER NOT NULL,
    validee_le TEXT NOT NULL
  );
  `,
  `
  -- La voix de travail et le texte qu'elle lit : s'il diffère de celui de la lettre, elle est périmée.
  CREATE TABLE voix (
    ami_id INTEGER PRIMARY KEY REFERENCES amis(id) ON DELETE CASCADE,
    texte TEXT NOT NULL,
    fichier TEXT NOT NULL,
    mots TEXT NOT NULL
  );
  -- Une copie validée a désormais toujours sa voix : celles d'avant sont à revalider.
  DROP TABLE copies_validees;
  CREATE TABLE copies_validees (
    ami_id INTEGER PRIMARY KEY REFERENCES amis(id) ON DELETE CASCADE,
    texte TEXT NOT NULL,
    fichier_voix TEXT NOT NULL,
    mots TEXT NOT NULL,
    revision INTEGER NOT NULL,
    validee_le TEXT NOT NULL
  );
  `,
  `
  -- Les images de travail. \`position\` est celle du mot dans le texte ; vide, le mot a disparu et \`mot\` dit lequel.
  CREATE TABLE images (
    fichier TEXT PRIMARY KEY,
    ami_id INTEGER NOT NULL REFERENCES amis(id) ON DELETE CASCADE,
    position INTEGER,
    mot TEXT NOT NULL
  );
  CREATE INDEX images_par_ami ON images (ami_id);
  ALTER TABLE copies_validees ADD COLUMN images TEXT NOT NULL DEFAULT '[]';
  `,
];

function ouvrir() {
  const { dossierDonnees } = config();
  mkdirSync(dossierDonnees, { recursive: true, mode: 0o700 });
  const base = new Database(path.join(dossierDonnees, "lettres.sqlite"));
  base.pragma("busy_timeout = 5000");
  base.pragma("journal_mode = WAL");
  base.pragma("foreign_keys = ON");
  base
    .transaction(() => {
      const version = base.pragma("user_version", { simple: true }) as number;
      for (const migration of MIGRATIONS.slice(version)) base.exec(migration);
      base.pragma(`user_version = ${Math.max(version, MIGRATIONS.length)}`);
    })
    .immediate();
  return base;
}

const partage = globalThis as typeof globalThis & { baseLettres?: Database.Database };

export function base(): Database.Database {
  return (partage.baseLettres ??= ouvrir());
}
