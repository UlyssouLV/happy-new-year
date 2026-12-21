import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, OUVERTURE, type Visiteur } from "./application";
import { photo } from "./photos";

const TEXTE = "Chère Camille,\n\nNous avons ri à Sète, puis à Lyon.";
const SETE = TEXTE.indexOf("Sète");
const LYON = TEXTE.indexOf("Lyon");
/** Une durée qu'on ne retrouve nulle part ailleurs dans une page. */
const RARE = 123.5;

type Pause = { id: number; position: number | null; mot: string; duree: number };

let app: Application;
let admin: Visiteur;
let ami: { id: number; chemin: string };
let revision: number;
beforeEach(async () => {
  app = await Application.demarrer();
  admin = await app.administrateur();
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" });
  const { id, lien } = await ajout.json();
  ami = { id, chemin: new URL(lien).pathname };
  revision = 0;
  await enregistrer(TEXTE);
});
afterEach(() => app.nettoyer());

const adresse = (suite: string) => `/api/admin/amis/${ami.id}/${suite}`;

/** Chaque geste réussi donne la révision du suivant. */
async function noter(reponse: Response) {
  const corps = await reponse.json();
  if (reponse.ok) revision = corps.revision;
  return { statut: reponse.status, ...corps } as {
    statut: number;
    code: string;
    message: string;
    etatVoix: string;
    images: { position: number }[];
    pauses: Pause[];
  };
}
const geste = async (methode: string, suite: string, corps = {}) =>
  noter(await admin.envoyer(methode, adresse(suite), { revision, ...corps }));
const enregistrer = (texte: string) => geste("PUT", "lettre", { texte });
const valider = () => geste("POST", "lettre/validation");
const poser = (position: number, duree: unknown, corps = {}) => geste("POST", "pauses", { position, duree, ...corps });
const places = (pauses: Pause[]) => pauses.map(({ position, mot, duree }) => [position, mot, duree]);
const etat = async () => /data-etat="([^"]*)"/.exec((await admin.page(`/admin/amis/${ami.id}`)).html)?.[1];
const pageAmi = async () => (await app.visiteur().page(ami.chemin)).html;

test("l'administrateur ajoute, modifie, déplace et retire une pause", async () => {
  const ajoutee = await poser(SETE, 0.5);
  expect(ajoutee.statut).toBe(200);
  expect(places(ajoutee.pauses)).toEqual([[SETE, "Sète,", 0.5]]);

  const modifiee = await poser(SETE, 300);
  expect(places(modifiee.pauses)).toEqual([[SETE, "Sète,", 300]]);

  const deplacee = await geste("PATCH", `pauses/${modifiee.pauses[0].id}`, { position: LYON });
  expect(places(deplacee.pauses)).toEqual([[LYON, "Lyon.", 300]]);

  await app.redemarrer();
  expect((await geste("DELETE", `pauses/${deplacee.pauses[0].id}`)).pauses).toEqual([]);
  expect((await geste("DELETE", `pauses/${deplacee.pauses[0].id}`)).statut).toBe(404);
});

test("une durée hors limites ou hors du pas est refusée avec la raison, et la pause en place est gardée", async () => {
  await poser(SETE, 2);
  for (const duree of [0, -1, 0.4, 0.75, 300.5, "2", null, undefined]) {
    const refus = await poser(SETE, duree);
    expect(refus.statut, `${duree}`).toBe(422);
    expect(refus.message, `${duree}`).toContain("de 0,5 s à 300 s, par pas de 0,5 s");
  }
  expect(places((await poser(LYON, 1)).pauses)).toEqual([
    [SETE, "Sète,", 2],
    [LYON, "Lyon.", 1],
  ]);
});

test("une pause se pose sur un mot, qui n'en porte qu'une mais peut avoir aussi une image", async () => {
  for (const position of [SETE + 1, TEXTE.length, -1]) expect((await poser(position, 1)).statut).toBe(422);
  await poser(SETE, 1);
  const { pauses } = await poser(LYON, 1);
  const occupe = await geste("PATCH", `pauses/${pauses[0].id}`, { position: LYON });
  expect(occupe.statut).toBe(422);
  expect(occupe.message).toContain("déjà une pause");

  const illustree = await noter(
    await admin.requete(adresse(`images?position=${SETE}&revision=${revision}`), {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array(await photo("jpeg")),
    }),
  );
  expect(illustree.images.map(({ position }) => position)).toEqual([SETE]);
  expect(illustree.pauses.map(({ position }) => position)).toEqual([SETE, LYON]);
});

test("la pause suit son mot ; s'il disparaît, la validation est refusée jusqu'à ce qu'elle soit replacée", async () => {
  await poser(SETE, 2);
  const texte = "Sète ! Ma chère Camille,\n\nCet été, nous avons ri à « Sète » puis à Lyon.";
  expect(places((await enregistrer(texte)).pauses)).toEqual([[texte.lastIndexOf("Sète"), "Sète", 2]]);

  const { pauses } = await enregistrer("Chère Camille,\n\nNous avons ri à Lyon.");
  expect(places(pauses)).toEqual([[null, "Sète", 2]]);
  expect((await admin.page(`/admin/amis/${ami.id}`)).html).toContain("a perdu son mot");
  await geste("POST", "voix");
  const refus = await valider();
  expect(refus.statut).toBe(422);
  expect(refus.message).toContain("La pause après « Sète » a perdu son mot");

  await geste("PATCH", `pauses/${pauses[0].id}`, { position: 0 });
  expect((await valider()).statut).toBe(200);
});

test("avant l'ouverture, toucher à une pause repasse la lettre en brouillon sans périmer la voix", async () => {
  await geste("POST", "voix");
  await valider();
  const gestes = [
    () => poser(SETE, 1),
    () => poser(SETE, 2),
    (id: number) => geste("PATCH", `pauses/${id}`, { position: LYON }),
    (id: number) => geste("DELETE", `pauses/${id}`),
  ];
  let id = 0;
  for (const agir of gestes) {
    const { statut, etatVoix, pauses } = await agir(id);
    expect([statut, etatVoix]).toEqual([200, "a-jour"]);
    id = pauses[0]?.id;
    expect(await etat()).toBe("brouillon");
    expect((await valider()).statut).toBe(200);
  }
});

test("la copie validée porte les pauses, dont rien n'est servi avant l'ouverture", async () => {
  await poser(SETE, RARE);
  await geste("POST", "voix");
  await valider();
  app.regler("2026-12-25T09:59:59Z");
  expect(await pageAmi()).not.toContain(`${RARE}`);
  expect((await app.visiteur().envoyer("POST", adresse("pauses"), { position: 0, duree: 1, revision })).status).toBe(401);
  app.regler(OUVERTURE);
  expect(await pageAmi()).toContain(`${RARE}`);
});

test("après l'ouverture, changer une pause demande confirmation et l'ami garde sa copie", async () => {
  const [{ id }] = (await poser(SETE, RARE)).pauses;
  await geste("POST", "voix");
  await valider();
  app.regler(APRES_OUVERTURE);

  for (const refus of [await poser(LYON, 1), await poser(SETE, 1), await geste("DELETE", `pauses/${id}`)]) {
    expect([refus.statut, refus.code]).toEqual([409, "confirmation"]);
  }
  expect((await geste("DELETE", `pauses/${id}`, { confirmer: true })).pauses).toEqual([]);
  expect(await etat()).toBe("correction");
  expect(await pageAmi()).toContain(`${RARE}`);
  await valider();
  expect(await pageAmi()).not.toContain(`${RARE}`);
});

test("une lettre modifiée ailleurs ne reçoit pas de pause au mauvais endroit", async () => {
  await enregistrer(`${TEXTE} Bises.`);
  revision -= 1;
  expect((await poser(SETE, 1)).statut).toBe(409);
});
