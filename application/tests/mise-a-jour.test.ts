import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, test } from "vitest";
import { Application, AVANT_OUVERTURE, type Visiteur } from "./application";
import { Serveur } from "./serveur";

let serveur: Serveur;
let app: Application;
let admin: Visiteur;
beforeEach(async () => {
  serveur = await new Serveur().lancer();
  app = await Application.demarrer(AVANT_OUVERTURE, serveur.config);
  admin = await app.administrateur();
  await livrer("v0.1.0");
});
afterEach(async () => {
  await app.nettoyer();
  serveur.arreter();
});

async function livrer(version: string, derniere?: string) {
  const { code, sortie } = await serveur.livrer(app.environnement, version, derniere);
  expect(code, sortie).toBe(0);
}

/** Un passage de la minuterie qui doit bien finir, qu'il installe ou non. */
async function passer() {
  const { code, sortie } = await serveur.passer(app.environnement);
  expect(code, sortie).toBe(0);
}
const passerEnEchec = async () => expect((await serveur.passer(app.environnement)).code).not.toBe(0);

const texte = async (chemin = "/admin") => (await admin.page(chemin)).html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "");
const enLigne = async () => /Version en ligne : (\S+), mise à jour le/.exec(await texte())?.[1];
const RATEE = /L’installation de la version (\S+) a échoué/;
const bandeau = async (chemin?: string) => RATEE.exec(await texte(chemin))?.[1];

const heureApres = (minutes: number) => new Date(Date.parse(AVANT_OUVERTURE) + minutes * 60_000).toISOString();
const minutesApres = (minutes: number) => app.regler(heureApres(minutes));

/** Un ami dont l'envoi est prévu dans tant de minutes. */
async function prevoir(minutes: number): Promise<number> {
  const { id } = await (await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" })).json();
  // 9 h UTC, donc 10 h à Paris.
  const heure = `2026-12-20T10:${String(minutes).padStart(2, "0")}`;
  expect((await admin.envoyer("PATCH", `/api/admin/amis/${id}/envoi`, { heure })).status).toBe(200);
  return id;
}

function noterEtat(id: number, etat: string) {
  const base = new Database(path.join(app.donnees, "lettres.sqlite"));
  base.prepare("UPDATE envois SET etat = ? WHERE ami_id = ?").run(etat, id);
  base.close();
}

test("une nouvelle Release définitive s'installe seule, une fois, et l'administration dit laquelle et quand", async () => {
  expect(await texte()).toMatch(/Version en ligne : v0\.1\.0, mise à jour le \d+ \S+ \d{4}, \d\d:\d\d/);
  serveur.publier("v0.1.0");
  await passer();
  expect(serveur.constructions).toBe(1); // celle de la livraison

  serveur.publier("v0.2.0");
  await passer();
  expect(await enLigne()).toBe("v0.2.0");
  expect(serveur.code).toBe("v0.2.0");
  expect(serveur.lire("code/.env")).toBe("secret du serveur");
  expect(serveur.existe("code/README.md")).toBe(false);
  expect(await bandeau()).toBeUndefined();

  await passer();
  expect(serveur.constructions).toBe(2);
});

test("ni pré-release, ni brouillon, ni version plus ancienne ou mal nommée ne s'installe", async () => {
  await livrer("v0.9.0");
  serveur.publier("v0.10.0-rc.1", { prerelease: true });
  serveur.publier("v0.10.0-rc.2"); // publiée par erreur comme définitive
  serveur.publier("v0.11.0", { prerelease: true });
  serveur.publier("v0.12.0", { draft: true });
  serveur.publier("essai");
  serveur.publier("v0.8.0");
  await passer();
  expect(await enLigne()).toBe("v0.9.0");

  // 10 vient après 9, et l'ordre de la liste ne compte pas.
  serveur.publier("v0.10.0");
  serveur.publier("v0.9.1");
  await passer();
  expect(await enLigne()).toBe("v0.10.0");
});

test("une livraison à la main n'est remplacée que par une Release publiée après elle", async () => {
  serveur.publier("v0.1.0");
  await livrer("8abf750", "v0.1.0");
  await passer();
  expect(await enLigne()).toBe("8abf750");
  serveur.publier("v0.2.0");
  await passer();
  expect(await enLigne()).toBe("v0.2.0");

  // Retour en arrière volontaire : la version écartée ne revient pas.
  await livrer("v0.1.0", "v0.2.0");
  await passer();
  expect(await enLigne()).toBe("v0.1.0");
});

test("rien ne s'installe dans les 15 minutes avant un envoi prévu, puis la mise à jour reprend", async () => {
  const id = await prevoir(16);
  serveur.publier("v0.2.0");
  minutesApres(1);
  await passer();
  expect(await enLigne()).toBe("v0.1.0");
  minutesApres(20); // en retard : il peut partir à tout instant
  await passer();
  expect(await enLigne()).toBe("v0.1.0");

  noterEtat(id, "en-cours");
  await passer();
  expect(await enLigne()).toBe("v0.1.0");
  expect(await bandeau()).toBeUndefined();

  noterEtat(id, "envoye");
  await passer();
  expect(await enLigne()).toBe("v0.2.0");
});

test("un envoi prévu dans plus de 15 minutes n'empêche rien", async () => {
  await prevoir(16);
  serveur.publier("v0.2.0");
  await passer();
  expect(await enLigne()).toBe("v0.2.0");
});

test("un envoi devenu proche pendant la construction reporte la mise à jour, sans rien redémarrer ni parler d'échec", async () => {
  const id = await prevoir(20);
  serveur.publier("v0.2.0");
  serveur.finirConstructionA(heureApres(10));
  await passer();
  expect(serveur.constructions).toBe(2);
  expect(serveur.misesEnLigne).toBe(1); // celle de la livraison
  expect(await enLigne()).toBe("v0.1.0");
  expect(serveur.code).toBe("v0.1.0");
  expect(serveur.lire("images/happy-new-year-expediteur")).toContain("v0.1.0");
  expect(await bandeau()).toBeUndefined();

  noterEtat(id, "envoye");
  await passer();
  expect(await enLigne()).toBe("v0.2.0");
});

test.each(["construction", "demarrage"] as const)(
  "une installation ratée (%s) laisse l'ancienne version en ligne, avec un bandeau jusqu'à la réussite suivante",
  async (panne) => {
    serveur.enPanne(panne);
    serveur.publier("v0.2.0");
    await passerEnEchec();
    expect(await enLigne()).toBe("v0.1.0");
    expect(serveur.code).toBe("v0.1.0");
    expect(serveur.lire("code/.env")).toBe("secret du serveur");
    expect(await bandeau()).toBe("v0.2.0");
    const { id } = await (await admin.envoyer("POST", "/api/admin/amis", { prenom: "Alix", numero: "0639980002" })).json();
    expect(await bandeau(`/admin/amis/${id}`)).toBe("v0.2.0");
    // Elle ne dit rien à qui n'est pas connecté.
    expect((await app.visiteur().page("/admin/connexion")).html).not.toMatch(RATEE);

    // Le même échec ne se répète pas toutes les 5 minutes : nouvel essai une heure plus tard.
    serveur.enPanne();
    minutesApres(55);
    await passer();
    expect(await enLigne()).toBe("v0.1.0");
    expect(await bandeau()).toBe("v0.2.0");
    minutesApres(60);
    await passer();
    expect(await enLigne()).toBe("v0.2.0");
    expect(await bandeau()).toBeUndefined();
  },
);

test("une version corrigée s'installe sans attendre, et une livraison à la main retire aussi le bandeau", async () => {
  serveur.enPanne("construction");
  serveur.publier("v0.2.0");
  await passerEnEchec();
  serveur.publier("v0.2.1");
  await passerEnEchec();
  expect(await bandeau()).toBe("v0.2.1");

  serveur.enPanne();
  serveur.publier("v0.2.2");
  await passer();
  expect(await enLigne()).toBe("v0.2.2");
  expect(await bandeau()).toBeUndefined();

  serveur.sansCode = true;
  serveur.publier("v0.3.0");
  await passerEnEchec();
  expect(await enLigne()).toBe("v0.2.2");
  expect(await bandeau()).toBe("v0.3.0");
  await livrer("v0.3.0");
  expect(await bandeau()).toBeUndefined();
});

test("scripts/livrer.sh livre toujours, en disant sa version et la dernière Release qu'il connaît", async () => {
  const { git, livrer } = serveur.preparerDepot("v0.2.0");
  git("tag", "v0.2.0-rc.1");
  const lancer = async () => {
    const { code, sortie } = await livrer(app.environnement);
    expect(code, sortie).toBe(0);
    return JSON.parse(serveur.lire("en-ligne.json"));
  };
  expect(await lancer()).toMatchObject({ version: expect.stringMatching(/^[0-9a-f]{7,}$/), derniere: "v0.0.0" });
  expect(serveur.code).toBe("v0.2.0");
  expect(serveur.existe("code/README.md")).toBe(false);

  git("tag", "v0.9.0");
  git("tag", "v0.10.0");
  git("tag", "-d", "v0.9.0");
  expect(await lancer()).toMatchObject({ version: "v0.10.0", derniere: "v0.10.0" });
  expect(await enLigne()).toBe("v0.10.0");
});
