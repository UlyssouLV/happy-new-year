import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "./config.ts";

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
  `
  -- L'envoi de chaque ami. États : voir EtatEnvoi dans file-envois.ts.
  CREATE TABLE envois (
    ami_id INTEGER PRIMARY KEY REFERENCES amis(id) ON DELETE CASCADE,
    prevu_le TEXT NOT NULL,
    etat TEXT NOT NULL DEFAULT 'prevu',
    -- Vide : le message type. Au départ, le texte exact qui est parti.
    message TEXT,
    parti_le TEXT,
    id_whatsapp TEXT,
    raison TEXT
  );
  INSERT INTO envois (ami_id, prevu_le)
    SELECT id, strftime('%Y-%m-%dT%H:%M:%fZ', '2026-12-25T10:00:00Z',
      '+' || (20 * (row_number() OVER (ORDER BY id) - 1)) || ' minutes')
    FROM amis;
  -- Ce que le processus d'envoi dit de WhatsApp, et ce que l'administrateur lui demande. La session est ailleurs.
  CREATE TABLE whatsapp (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    etat TEXT NOT NULL DEFAULT 'a-relier',
    qr TEXT,
    vu_le TEXT,
    liaison_demandee INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO whatsapp (id) VALUES (1);
  `,
  `
  -- Ce que le message et la lettre sont devenus. \`ouverte_le\` est la première ouverture : rien ne compte les suivantes.
  ALTER TABLE envois ADD COLUMN distribue_le TEXT;
  ALTER TABLE envois ADD COLUMN lu_le TEXT;
  ALTER TABLE envois ADD COLUMN ouverte_le TEXT;
  -- Pourquoi la file est suspendue, s'il y a lieu : voir Suspension dans file-envois.ts.
  ALTER TABLE whatsapp ADD COLUMN suspension TEXT;
  ALTER TABLE whatsapp ADD COLUMN suspension_ami_id INTEGER REFERENCES amis(id) ON DELETE SET NULL;
  -- Un compte a été connecté : s'il faut le relier de nouveau, c'est une déconnexion.
  ALTER TABLE whatsapp ADD COLUMN relie INTEGER NOT NULL DEFAULT 0;
  UPDATE whatsapp SET relie = 1 WHERE etat = 'connecte';
  -- Depuis quand \`etat\` n'a pas changé.
  ALTER TABLE whatsapp ADD COLUMN depuis TEXT;
  `,
  `
  -- Les pauses de travail, posées après un mot. \`position\` et \`mot\` : comme pour une image. \`duree\` est en secondes.
  CREATE TABLE pauses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ami_id INTEGER NOT NULL REFERENCES amis(id) ON DELETE CASCADE,
    position INTEGER,
    mot TEXT NOT NULL,
    duree REAL NOT NULL
  );
  CREATE INDEX pauses_par_ami ON pauses (ami_id);
  ALTER TABLE copies_validees ADD COLUMN pauses TEXT NOT NULL DEFAULT '[]';
  `,
  `
  -- Les vidéos de travail. \`position\` et \`mot\` : comme pour une image. États : voir EtatVideo dans lettres.ts.
  CREATE TABLE videos (
    fichier TEXT PRIMARY KEY,
    ami_id INTEGER NOT NULL REFERENCES amis(id) ON DELETE CASCADE,
    position INTEGER,
    mot TEXT NOT NULL,
    etat TEXT NOT NULL DEFAULT 'envoi',
    -- Le fichier choisi, tel que le navigateur le décrit : il permet de le reconnaître pour reprendre son envoi.
    nom TEXT NOT NULL,
    taille INTEGER NOT NULL,
    modifie_le INTEGER NOT NULL,
    -- Pourquoi la conversion a échoué.
    raison TEXT
  );
  CREATE INDEX videos_par_ami ON videos (ami_id);
  ALTER TABLE copies_validees ADD COLUMN videos TEXT NOT NULL DEFAULT '[]';
  `,
  `
  -- La vidéo convertie, telle que l'ami la télécharge : son poids en octets et sa durée en secondes.
  ALTER TABLE videos ADD COLUMN taille_convertie INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE videos ADD COLUMN duree REAL NOT NULL DEFAULT 0;
  `,
  `
  -- La dernière installation automatique qui a échoué. Ce qui est en ligne se lit dans l'image : voir mises-a-jour.ts.
  CREATE TABLE mise_a_jour_ratee (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    version TEXT NOT NULL,
    ratee_le TEXT NOT NULL
  );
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
