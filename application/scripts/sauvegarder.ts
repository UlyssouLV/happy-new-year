// Copie la base et les fichiers dans <destination>/<date>, puis supprime les copies de plus de 14 jours.
// Une copie est un dossier de données complet : la restaurer, c'est la donner à l'application.
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { maintenant } from "../lib/horloge.ts";
import { ORIGINAUX } from "../lib/originaux.ts";

const JOURS_GARDES = 14;
const BASE = "lettres.sqlite";
// Elle donne accès au compte, et une vieille session ne vaut rien. Sans elle, une copie restaurée n'envoie aucun message.
const SESSION_WHATSAPP = "whatsapp.sqlite";

const source = process.env.DOSSIER_DONNEES;
const destination = process.argv[2];
if (!source || !destination) throw new Error("Usage : DOSSIER_DONNEES=… node scripts/sauvegarder.ts <destination>");
if (!existsSync(destination)) throw new Error(`Le dossier des sauvegardes n'existe pas : ${destination}`);

process.umask(0o077);
const heure = maintenant();
const nom = `${heure.toISOString().slice(0, 19).replaceAll(":", "-")}Z`;
// Le nom définitif n'est donné qu'à une copie complète.
const enCours = path.join(destination, ".en-cours");
rmSync(enCours, { recursive: true, force: true });
mkdirSync(enCours);
// Une copie ratée ne laisse rien derrière elle.
process.on("exit", () => rmSync(enCours, { recursive: true, force: true }));

// La base d'abord : un fichier qu'elle cite est déjà écrit. Sa copie est cohérente même en pleine écriture.
const base = new Database(path.join(source, BASE), { readonly: true, fileMustExist: true });
await base.backup(path.join(enCours, BASE));
base.close();

const copie = new Database(path.join(enCours, BASE));
copie.pragma("journal_mode = DELETE"); // un seul fichier, sans journal à côté
const controle = copie.pragma("integrity_check", { simple: true });
copie.close();
if (controle !== "ok") throw new Error(`La copie de la base est abîmée : ${controle}`);

// Les originaux pèsent plusieurs gigaoctets, incomplets ou bientôt supprimés. Une fois converties, les vidéos sont copiées.
cpSync(source, enCours, {
  recursive: true,
  filter: (fichier) => ![BASE, SESSION_WHATSAPP, ORIGINAUX].some((nom) => path.relative(source, fichier).startsWith(nom)),
});
renameSync(enCours, path.join(destination, nom));

for (const ancienne of readdirSync(destination)) {
  const date = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/.exec(ancienne);
  if (!date) continue;
  const age = heure.getTime() - Date.parse(`${date[1]}T${date[2]}:${date[3]}:${date[4]}Z`);
  if (age > JOURS_GARDES * 24 * 3600 * 1000) rmSync(path.join(destination, ancienne), { recursive: true });
}
console.log(`Sauvegarde faite : ${nom}`);
