import { readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, OUVERTURE, type Visiteur } from "./application";
import { couleurEn, HEIC, photo, SECRET } from "./photos";

const TEXTE = "Chère Camille,\n\nNous avons ri à Sète, puis à Lyon.";
const SETE = TEXTE.indexOf("Sète");
const LYON = TEXTE.indexOf("Lyon");

type Image = { fichier: string; position: number | null; mot: string };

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
  return { statut: reponse.status, ...corps } as { statut: number; code: string; message: string; images: Image[] };
}
const geste = async (methode: string, suite: string, corps = {}) =>
  noter(await admin.envoyer(methode, adresse(suite), { revision, ...corps }));
const enregistrer = (texte: string) => geste("PUT", "lettre", { texte });
const valider = () => geste("POST", "lettre/validation");

async function deposer(position: number, contenu: Uint8Array, suite = "", visiteur = admin) {
  return visiteur.requete(adresse(`images?position=${position}&revision=${revision}${suite}`), {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: new Uint8Array(contenu),
  });
}
const ancrer = async (position: number, contenu: Uint8Array, suite?: string) =>
  noter(await deposer(position, contenu, suite));

async function voir(fichier: string) {
  const reponse = await admin.requete(adresse(`images/${fichier}`));
  return { statut: reponse.status, entetes: reponse.headers, contenu: Buffer.from(await reponse.arrayBuffer()) };
}
const places = (images: Image[]) => images.map(({ position, mot }) => [position, mot]);
const etat = async () => /data-etat="([^"]*)"/.exec((await admin.page(`/admin/amis/${ami.id}`)).html)?.[1];
const recevoir = (fichier: string) => app.visiteur().requete(`${ami.chemin}/images/${fichier}`);

test("l'administrateur ancre, remplace, déplace et retire une image", async () => {
  const ancree = await ancrer(SETE, await photo("jpeg", { couleur: "#ff0000" }));
  expect(ancree.statut).toBe(200);
  expect(places(ancree.images)).toEqual([[SETE, "Sète,"]]);
  const premiere = ancree.images[0].fichier;

  const remplacee = await ancrer(SETE, await photo("jpeg", { couleur: "#0000ff" }));
  expect(places(remplacee.images)).toEqual([[SETE, "Sète,"]]);
  const { fichier } = remplacee.images[0];
  expect(await couleurEn((await voir(fichier)).contenu, 0.5, 0.5)).toBe("bleu");
  expect((await voir(premiere)).statut).toBe(404);

  const deplacee = await geste("PATCH", `images/${fichier}`, { position: LYON });
  expect(places(deplacee.images)).toEqual([[LYON, "Lyon."]]);

  await app.redemarrer();
  const retiree = await geste("DELETE", `images/${fichier}`);
  expect(retiree.images).toEqual([]);
  expect((await voir(fichier)).statut).toBe(404);
  expect(readdirSync(path.join(app.donnees, "images"))).toEqual([]);
});

test("deux images ne partagent pas un mot, et une image se pose toujours sur un mot", async () => {
  await ancrer(SETE, await photo("png"));
  const { images } = await ancrer(LYON, await photo("png"));
  const occupe = await geste("PATCH", `images/${images[0].fichier}`, { position: LYON });
  expect(occupe.statut).toBe(422);
  expect(occupe.message).toContain("déjà une image");
  for (const position of [SETE + 1, TEXTE.length, -1]) {
    expect((await ancrer(position, await photo("png"))).statut, `${position}`).toBe(422);
  }
});

test("JPEG, PNG, WebP et HEIC sont acceptés, réduits, redressés et servis sans métadonnées", async () => {
  const grande = { largeur: 4000, hauteur: 3000 };
  const photos: [string, Buffer, number, number][] = [
    ["jpeg", await photo("jpeg", grande), 1600, 1200],
    ["png", await photo("png", grande), 1600, 1200],
    ["webp", await photo("webp", grande), 1600, 1200],
    ["heic", HEIC, 320, 240],
  ];
  for (const [format, contenu, largeur, hauteur] of photos) {
    expect(contenu.includes(SECRET), format).toBe(true);
    const { statut, images } = await ancrer(SETE, contenu);
    expect(statut, format).toBe(200);
    const servie = await voir(images[0].fichier);
    expect(servie.entetes.get("content-type"), format).toBe("image/webp");
    const { width, height, exif, xmp, iptc } = await sharp(servie.contenu).metadata();
    expect({ width, height, exif, xmp, iptc }, format).toEqual({ width: largeur, height: hauteur });
    expect(servie.contenu.includes(SECRET), format).toBe(false);
    expect(await couleurEn(servie.contenu, 0.5, 0.1), format).toBe("rouge");
    expect(await couleurEn(servie.contenu, 0.5, 0.9), format).toBe("bleu");
  }

  // Orientation 6 : le téléphone était tenu debout, le haut de la scène est à gauche du fichier.
  const { images } = await ancrer(SETE, await photo("jpeg", { orientation: 6 }));
  const { contenu } = await voir(images[0].fichier);
  expect(await sharp(contenu).metadata()).toMatchObject({ width: 240, height: 320 });
  expect(await couleurEn(contenu, 0.9, 0.5)).toBe("rouge");
  expect(await couleurEn(contenu, 0.1, 0.5)).toBe("bleu");
});

test("un autre fichier est refusé avec une explication, et l'image en place est gardée", async () => {
  const { images } = await ancrer(SETE, await photo("jpeg"));
  const refuses: [string, Uint8Array, string][] = [
    ["un GIF", await photo("gif"), "JPEG, PNG, WebP ou HEIC"],
    ["un SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), "JPEG, PNG, WebP ou HEIC"],
    ["un PDF", Buffer.from("%PDF-1.7 …"), "JPEG, PNG, WebP ou HEIC"],
    ["rien", Buffer.alloc(0), "JPEG, PNG, WebP ou HEIC"],
    ["un JPEG abîmé", (await photo("jpeg")).subarray(0, 60), "illisible"],
    ["un HEIC abîmé", HEIC.subarray(0, 400), "illisible"],
  ];
  for (const [nom, contenu, cause] of refuses) {
    const refus = await ancrer(SETE, contenu);
    expect(refus.statut, nom).toBe(422);
    expect(refus.message, nom).toContain(cause);
  }
  const lourde = await ancrer(SETE, Buffer.alloc(41 * 1024 * 1024));
  expect(lourde.statut).toBe(413);
  expect(lourde.message).toContain("40 Mo");
  expect((await voir(images[0].fichier)).statut).toBe(200);
});

test("quand le texte change ailleurs, les images restent sur leurs mots", async () => {
  await ancrer(SETE, await photo("jpeg"));
  await ancrer(LYON, await photo("jpeg"));
  const suivies = async (texte: string, mots: string[]) => {
    const { images } = await enregistrer(texte);
    expect(images.map(({ mot }) => mot), texte).toEqual(mots);
    for (const { position, mot } of images) expect(texte.slice(position!, position! + mot.length), texte).toBe(mot);
    return images.map(({ position }) => position);
  };
  // Avant, entre et après, en un seul enregistrement.
  await suivies("Ma chère Camille,\n\nCet été, nous avons ri à Sète, oui, puis enfin à Lyon. Bises.", ["Sète,", "Lyon."]);
  // Le même mot ajouté plus tôt ne vole pas l'image ; la ponctuation peut changer.
  const texte = "Lyon ! Ma chère Camille,\n\nCet été, nous avons ri à « Sète » puis enfin à Lyon… Bises.";
  expect(await suivies(texte, ["Sète", "Lyon…"])).toEqual([texte.indexOf("Sète"), texte.lastIndexOf("Lyon")]);
  // Une phrase changée de place emporte son image.
  await suivies("Nous avons ri à Sète. Puis nous étions à Lyon.", ["Sète.", "Lyon."]);
  await suivies("Puis nous étions à Lyon. Nous avons ri à Sète.", ["Lyon.", "Sète."]);
});

test("si le mot d'une image disparaît, l'administrateur est averti et la validation est refusée", async () => {
  await ancrer(SETE, await photo("jpeg"));
  await ancrer(LYON, await photo("jpeg"));
  const { images } = await enregistrer("Chère Camille,\n\nNous avons ri à Lyon.");
  const perdue = images.find(({ position }) => position === null)!;
  expect(perdue.mot).toBe("Sète,");
  expect(images.find(({ mot }) => mot === "Lyon.")!.position).toBe("Chère Camille,\n\nNous avons ri à Lyon.".indexOf("Lyon"));
  expect((await admin.page(`/admin/amis/${ami.id}`)).html).toContain("a perdu son mot");

  await geste("POST", "voix");
  const refus = await valider();
  expect(refus.statut).toBe(422);
  expect(refus.message).toContain("Sète");

  await geste("PATCH", `images/${perdue.fichier}`, { position: 0 });
  expect((await valider()).statut).toBe(200);
});

test("avant l'ouverture, aucune image n'est accessible par le lien de l'ami", async () => {
  const { images } = await ancrer(SETE, await photo("jpeg"));
  const { fichier } = images[0];
  await geste("POST", "voix");
  await valider();
  app.regler("2026-12-25T09:59:59Z");
  expect((await recevoir(fichier)).status).toBe(404);
  expect((await app.visiteur().page(ami.chemin)).html).not.toContain(fichier);
  expect((await app.visiteur().requete(adresse(`images/${fichier}`))).status).toBe(401);
  expect((await deposer(SETE, HEIC, "", app.visiteur())).status).toBe(401);

  app.regler(OUVERTURE);
  expect((await recevoir(fichier)).status).toBe(200);
  expect((await recevoir("..%2F..%2Flettres.sqlite")).status).toBe(404);
  expect((await app.visiteur().requete(`/l/${"A".repeat(43)}/images/${fichier}`)).status).toBe(404);
});

test("avant l'ouverture, toucher à une image repasse la lettre en brouillon sans périmer la voix", async () => {
  await geste("POST", "voix");
  await valider();
  const { images } = await ancrer(SETE, await photo("jpeg"));
  expect(await etat()).toBe("brouillon");
  expect((await valider()).statut).toBe(200);
  await geste("PATCH", `images/${images[0].fichier}`, { position: LYON });
  expect(await etat()).toBe("brouillon");
  await valider();
  await geste("DELETE", `images/${images[0].fichier}`);
  expect(await etat()).toBe("brouillon");
});

test("après l'ouverture, changer une image demande confirmation et l'ami garde les images validées", async () => {
  const ancienne = (await ancrer(SETE, await photo("jpeg"))).images[0].fichier;
  await geste("POST", "voix");
  await valider();
  app.regler(APRES_OUVERTURE);

  const nouvelle = await photo("png");
  const refus = await ancrer(SETE, nouvelle);
  expect([refus.statut, refus.code]).toEqual([409, "confirmation"]);
  expect((await geste("DELETE", `images/${ancienne}`)).code).toBe("confirmation");

  const { images } = await ancrer(SETE, nouvelle, "&confirmer=true");
  expect(await etat()).toBe("correction");
  expect((await recevoir(ancienne)).status).toBe(200);
  expect((await recevoir(images[0].fichier)).status).toBe(404);

  await valider();
  expect((await recevoir(ancienne)).status).toBe(404);
  expect((await recevoir(images[0].fichier)).status).toBe(200);
  expect(readdirSync(path.join(app.donnees, "images"))).toEqual([images[0].fichier]);
});

test("une lettre modifiée ailleurs ne reçoit pas d'image au mauvais endroit", async () => {
  await enregistrer(`${TEXTE} Bises.`);
  revision -= 1;
  expect((await ancrer(SETE, await photo("jpeg"))).statut).toBe(409);
});
