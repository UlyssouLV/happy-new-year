import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, AVANT_OUVERTURE } from "./application";
import { photo } from "./photos";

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
  await admin.envoyer("POST", `/api/admin/amis/${id}/voix`, { revision: 1 });
  const depot = await admin.requete(`/api/admin/amis/${id}/images?position=0&revision=2`, {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: new Uint8Array(await photo("jpeg")),
  });
  const { images } = await depot.json();
  await admin.envoyer("POST", `/api/admin/amis/${id}/lettre/validation`, { revision: 3 });
  const { pathname } = new URL(lien);
  return { chemin: pathname, image: `${pathname}/images/${images[0].fichier}` };
}

test("une sauvegarde faite pendant que l'application tourne se restaure à part, lettre et fichiers compris", async () => {
  const { chemin, image } = await ecrire("Chère Camille, l’été à Sète.");

  sauvegarder();
  const [nom, ...autres] = readdirSync(sauvegardes);
  expect(autres).toEqual([]);

  const restauree = await Application.demarrer(APRES_OUVERTURE, { DOSSIER_DONNEES: path.join(sauvegardes, nom) });
  try {
    expect((await restauree.visiteur().page(chemin)).html).toContain("Chère Camille, l’été à Sète.");
    const voix = await restauree.visiteur().requete(`${chemin}/voix`);
    expect(await voix.text()).toBe("son de : Chère Camille, l’été à Sète.");
    expect((await restauree.visiteur().requete(image)).status).toBe(200);
  } finally {
    await restauree.nettoyer();
  }
});

test("la session WhatsApp, qui donne accès au compte, n'entre pas dans les sauvegardes", () => {
  for (const nom of ["whatsapp.sqlite", "whatsapp.sqlite-wal", "whatsapp.sqlite-shm"]) {
    writeFileSync(path.join(app.donnees, nom), "session");
  }
  sauvegarder();
  const [copie] = readdirSync(sauvegardes);
  expect(readdirSync(path.join(sauvegardes, copie))).toEqual(["lettres.sqlite"]);
});

test("une vidéo prête est sauvegardée, mais pas les originaux en envoi ou en conversion", () => {
  for (const dossier of ["videos", "videos-en-cours"]) {
    mkdirSync(path.join(app.donnees, dossier), { recursive: true });
    writeFileSync(path.join(app.donnees, dossier, "souvenir.mp4"), "vidéo");
  }
  sauvegarder();
  const [copie] = readdirSync(sauvegardes);
  expect(readdirSync(path.join(sauvegardes, copie)).sort()).toEqual(["lettres.sqlite", "videos"]);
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
