import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, AVANT_OUVERTURE } from "./application";

let app: Application;
let sauvegardes: string;
beforeEach(async () => {
  sauvegardes = mkdtempSync(path.join(tmpdir(), "sauvegardes-"));
  app = await Application.demarrer();
});
afterEach(async () => {
  await app.nettoyer();
  rmSync(sauvegardes, { recursive: true, force: true });
});

const commande = (donnees = app.donnees) =>
  [
    process.execPath,
    ["scripts/sauvegarder.ts", sauvegardes],
    {
      cwd: path.resolve(import.meta.dirname, ".."),
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "production",
        DOSSIER_DONNEES: donnees,
        HORLOGE_FICHIER: app.horloge,
      },
    },
  ] as const;

const sauvegarder = () => execFileSync(...commande());

async function ecrire(texte: string) {
  const admin = await app.administrateur();
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" });
  const { id, lien } = await ajout.json();
  await admin.envoyer("PUT", `/api/admin/amis/${id}/lettre`, { texte, revision: 0 });
  await admin.envoyer("POST", `/api/admin/amis/${id}/lettre/validation`, { revision: 1 });
  return new URL(lien).pathname;
}

test("une sauvegarde faite pendant que l'application tourne se restaure à part, lettre et fichiers compris", async () => {
  const chemin = await ecrire("Chère Camille, l’été à Sète.");
  mkdirSync(path.join(app.donnees, "voix"));
  writeFileSync(path.join(app.donnees, "voix", "1.mp3"), "du son");

  sauvegarder();
  const [nom, ...autres] = readdirSync(sauvegardes);
  expect(autres).toEqual([]);

  const restauree = await Application.demarrer(APRES_OUVERTURE, { DOSSIER_DONNEES: path.join(sauvegardes, nom) });
  try {
    expect((await restauree.visiteur().page(chemin)).html).toContain("Chère Camille, l’été à Sète.");
  } finally {
    await restauree.nettoyer();
  }
  expect(readFileSync(path.join(sauvegardes, nom, "voix", "1.mp3"), "utf8")).toBe("du son");
});

test("les sauvegardes de plus de 14 jours sont supprimées, et rien d'autre", () => {
  const jour = 24 * 3600 * 1000;
  const debut = new Date(AVANT_OUVERTURE).getTime();
  mkdirSync(path.join(sauvegardes, "à garder"));

  for (const passes of [0, 1, 14, 15]) {
    app.regler(new Date(debut + passes * jour).toISOString());
    sauvegarder();
  }

  expect(readdirSync(sauvegardes).sort()).toEqual([
    "2026-12-21T09-00-00Z",
    "2027-01-03T09-00-00Z",
    "2027-01-04T09-00-00Z",
    "à garder",
  ]);
});

test("une sauvegarde ratée se signale et ne supprime aucune ancienne sauvegarde", () => {
  sauvegarder();
  app.regler("2027-02-01T09:00:00Z");

  const [programme, arguments_, options] = commande(path.join(sauvegardes, "absent"));
  expect(spawnSync(programme, arguments_, options).status).not.toBe(0);

  expect(readdirSync(sauvegardes)).toEqual(["2026-12-20T09-00-00Z"]);
});
