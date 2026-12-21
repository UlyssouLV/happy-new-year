import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { type Browser, chromium } from "playwright-core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, AVANT_OUVERTURE, MOT_DE_PASSE, OUVERTURE, type Visiteur } from "./application";
import { photo } from "./photos";
import { barriere, examiner, lireBandes, LIEU, lourde, video, videoHdr } from "./videos";

const TEXTE = "Chère Camille,\n\nNous avons ri à Sète, puis à Lyon.";
const SETE = TEXTE.indexOf("Sète");
const LYON = TEXTE.indexOf("Lyon");
const MORCEAU = 4 * 1024 * 1024;

type Video = { fichier: string; position: number | null; mot: string; etat: string; recu: number; raison: string | null };

let conversion: ReturnType<typeof barriere>;
let app: Application;
let admin: Visiteur;
let ami: { id: number; chemin: string };
let revision: number;
let navigateur: Browser | undefined;
beforeEach(async () => {
  conversion = barriere();
  // Une adresse sans HTTPS : le navigateur garde alors le cookie de session.
  app = await Application.demarrer(AVANT_OUVERTURE, { PATH: conversion.PATH, URL_PUBLIQUE: "http://127.0.0.1" });
  admin = await app.administrateur();
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" });
  const { id, lien } = await ajout.json();
  ami = { id, chemin: new URL(lien).pathname };
  revision = 0;
  await enregistrer(TEXTE);
});
afterEach(async () => {
  await navigateur?.close();
  navigateur = undefined;
  await app.nettoyer();
  conversion.nettoyer();
});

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
    videos: Video[];
  };
}
const geste = async (methode: string, suite: string, corps = {}) =>
  noter(await admin.envoyer(methode, adresse(suite), { revision, ...corps }));
const enregistrer = (texte: string) => geste("PUT", "lettre", { texte });
const valider = () => geste("POST", "lettre/validation");
const ancrer = (position: number, taille: number, corps = {}) =>
  geste("POST", "videos", { position, taille, nom: "IMG_1.MOV", modifieLe: 1, ...corps });

async function deposer(fichier: string, debut: number, contenu: Buffer, visiteur = admin) {
  const reponse = await visiteur.requete(adresse(`videos/${fichier}/morceaux?debut=${debut}`), {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: new Uint8Array(contenu.subarray(debut, debut + MORCEAU)),
  });
  return { statut: reponse.status, ...(await reponse.json()) } as Video & { statut: number; message: string };
}

const lister = async (): Promise<Video[]> => (await (await admin.requete(adresse("videos"))).json()).videos;
const trouver = async (fichier: string) => (await lister()).find((video) => video.fichier === fichier)!;
const finir = (fichier: string) =>
  expect.poll(async () => (await trouver(fichier)).etat, { timeout: 15_000 }).not.toBe("conversion");

/** Ancre une vidéo et l'envoie en entier, sans attendre sa conversion. */
async function envoyer(position: number, contenu: Buffer, corps = {}) {
  const ancree = await ancrer(position, contenu.length, corps);
  expect(ancree.statut, ancree.message).toBe(200);
  const { fichier } = ancree.videos.find((video) => video.position === position)!;
  for (let debut = 0; debut < contenu.length; debut += MORCEAU) {
    expect((await deposer(fichier, debut, contenu)).statut).toBe(200);
  }
  return fichier;
}
async function preparer(position: number, contenu = video(), corps = {}) {
  const fichier = await envoyer(position, contenu, corps);
  await finir(fichier);
  expect(await trouver(fichier)).toMatchObject({ etat: "prete", raison: null });
  return fichier;
}

const contenuDe = async (reponse: Response) => Buffer.from(await reponse.arrayBuffer());
const voir = (fichier: string, headers = {}) => admin.requete(adresse(`videos/${fichier}`), { headers });
const recevoir = (fichier: string, headers = {}) =>
  app.visiteur().requete(`${ami.chemin}/videos/${fichier}`, { headers });
const places = (videos: Video[]) => videos.map(({ position, mot }) => [position, mot]);
const etat = async () => /data-etat="([^"]*)"/.exec((await admin.page(`/admin/amis/${ami.id}`)).html)?.[1];
const dossier = (nom: string) => readdirSync(path.join(app.donnees, nom));

test("l'administrateur ancre, remplace, déplace et retire une vidéo", async () => {
  const premiere = await preparer(SETE);
  expect(places(await lister())).toEqual([[SETE, "Sète,"]]);
  const seconde = await preparer(SETE);
  expect(places(await lister())).toEqual([[SETE, "Sète,"]]);
  expect((await voir(premiere)).status).toBe(404);

  const deplacee = await geste("PATCH", `videos/${seconde}`, { position: LYON });
  expect(places(deplacee.videos)).toEqual([[LYON, "Lyon."]]);

  await app.redemarrer();
  expect((await voir(seconde)).status).toBe(200);
  expect((await geste("DELETE", `videos/${seconde}`)).videos).toEqual([]);
  expect((await geste("DELETE", `videos/${seconde}`)).statut).toBe(404);
  expect([dossier("videos"), dossier("videos-en-cours")]).toEqual([[], []]);
});

test("un mot porte une image ou une vidéo, jamais les deux, mais une pause va avec l'une comme l'autre", async () => {
  const contenu = new Uint8Array(await photo("jpeg"));
  const illustrer = async (position: number) =>
    noter(
      await admin.requete(adresse(`images?position=${position}&revision=${revision}`), {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: contenu,
      }),
    );
  const { images } = (await illustrer(SETE)) as unknown as { images: { fichier: string }[] };
  const { videos } = await ancrer(LYON, 10);

  for (const refus of [await ancrer(SETE, 10), await geste("PATCH", `videos/${videos[0].fichier}`, { position: SETE })]) {
    expect(refus.statut).toBe(422);
    expect(refus.message).toContain("déjà une image");
  }
  for (const refus of [await illustrer(LYON), await geste("PATCH", `images/${images[0].fichier}`, { position: LYON })]) {
    expect(refus.statut).toBe(422);
    expect(refus.message).toContain("déjà une vidéo");
  }
  await ancrer(0, 10);
  expect((await geste("PATCH", `videos/${videos[0].fichier}`, { position: 0 })).message).toContain("déjà une vidéo");
  for (const position of [SETE + 1, TEXTE.length, -1]) expect((await ancrer(position, 10)).statut).toBe(422);
  expect((await geste("POST", "pauses", { position: LYON, duree: 1 })).statut).toBe(200);
});

test("une vidéo de plus de 5 Go est refusée avec la raison, et celle en place est gardée", async () => {
  const [{ fichier }] = (await ancrer(SETE, 5 * 1024 ** 3)).videos;
  const refus = await ancrer(SETE, 5 * 1024 ** 3 + 1);
  expect(refus.statut).toBe(413);
  expect(refus.message).toContain("5 Go au plus");
  expect((await ancrer(SETE, 0)).statut).toBe(422);
  expect((await ancrer(SETE, 1.5)).statut).toBe(400);
  expect((await lister()).map((video) => video.fichier)).toEqual([fichier]);
});

test("un envoi interrompu reprend au morceau suivant, et la vidéo arrive intacte", async () => {
  conversion.baisser();
  const contenu = lourde();
  expect(contenu.length).toBeGreaterThan(2 * MORCEAU);
  const [{ fichier }] = (await ancrer(SETE, contenu.length)).videos;
  expect(await deposer(fichier, 0, contenu)).toMatchObject({ statut: 200, etat: "envoi", recu: MORCEAU });

  // La connexion tombe au milieu du deuxième morceau.
  const { hostname, port } = new URL(app.url);
  const cookie = (await admin.connexion()).headers.getSetCookie()[0].split(";")[0];
  await new Promise<void>((resolve) => {
    const prise = net.connect(Number(port), hostname, () => {
      prise.write(
        `POST ${adresse(`videos/${fichier}/morceaux?debut=${MORCEAU}`)} HTTP/1.1\r\nHost: ${hostname}\r\nCookie: ${cookie}\r\n` +
          `Content-Type: application/octet-stream\r\nContent-Length: ${MORCEAU}\r\n\r\n`,
      );
      prise.write(contenu.subarray(MORCEAU, MORCEAU + 1000), () => setTimeout(() => resolve(void prise.destroy()), 200));
    });
  });
  await app.redemarrer();
  expect(await trouver(fichier)).toMatchObject({ etat: "envoi", recu: MORCEAU });

  // Un morceau déjà reçu, en avance ou tronqué n'abîme rien.
  for (const refus of [
    await deposer(fichier, 0, contenu),
    await deposer(fichier, 2 * MORCEAU, contenu),
    await deposer(fichier, MORCEAU, contenu.subarray(0, MORCEAU + 1000)),
  ]) {
    expect(refus.statut).toBe(409);
  }
  expect((await trouver(fichier)).recu).toBe(MORCEAU);

  await deposer(fichier, MORCEAU, contenu);
  expect(await deposer(fichier, 2 * MORCEAU, contenu)).toMatchObject({ statut: 200, etat: "conversion" });
  expect(readFileSync(path.join(app.donnees, "videos-en-cours", fichier)).equals(contenu)).toBe(true);
  conversion.lever();
  await finir(fichier);
  expect(examiner(await contenuDe(await voir(fichier))).duree).toBeCloseTo(1, 0);
});

test("la vidéo devient un MP4 H.264/AAC de 1080p au plus, sans lieu de tournage, et l'original disparaît", async () => {
  const vp9 = { codec: ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8"], son: ["-c:a", "libopus"] };
  const cas: [string, Buffer, number, number][] = [
    ["mov couchée", video("mov", { largeur: 3840, hauteur: 2160, images: 5 }), 1920, 1080],
    ["mp4 debout", video("mp4", { largeur: 2160, hauteur: 3840, images: 5 }), 1080, 1920],
    ["m4v petite", video("m4v", { codec: ["-c:v", "libx264"] }), 320, 240],
    ["webm", video("webm", vp9), 320, 240],
  ];
  for (const [nom, contenu, width, height] of cas) {
    if (!nom.startsWith("webm")) expect(contenu.includes(LIEU), nom).toBe(true);
    const fichier = await preparer(SETE, contenu);
    const reponse = await voir(fichier);
    expect(reponse.headers.get("content-type"), nom).toBe("video/mp4");
    const servie = await contenuDe(reponse);
    const { image, son, duree } = examiner(servie);
    expect(image, nom).toMatchObject({ codec_name: "h264", pix_fmt: "yuv420p", width, height });
    expect(son, nom).toMatchObject({ codec_name: "aac" });
    expect(duree, nom).toBeCloseTo(1, 0);
    expect(servie.includes(LIEU), nom).toBe(false);
    // L'index précède les images : la lecture commence avant la fin du téléchargement.
    expect(servie.indexOf("moov"), nom).toBeLessThan(servie.indexOf("mdat"));
    expect(dossier("videos-en-cours"), nom).toEqual([]);
  }
  expect(dossier("videos")).toHaveLength(1);
});

const avecZscale = `${execFileSync("ffmpeg", ["-hide_banner", "-filters"], { stdio: ["ignore", "pipe", "ignore"] })}`.includes(" zscale ");
test.skipIf(!avecZscale)("une vidéo HDR garde sa luminosité et ses couleurs", async () => {
  // Au-delà du blanc, la couleur attendue est la plus claire de même teinte.
  const bandes: [string, [number, number, number], number, [number, number, number]?][] = [
    ["gris moyen", [128, 128, 128], 1],
    ["blanc de référence", [255, 255, 255], 1],
    ["rouge", [200, 50, 50], 1],
    ["bleu", [50, 100, 200], 1],
    ["peau", [200, 150, 120], 1],
    ["reflet blanc", [255, 255, 255], 4],
    ["peau en plein soleil", [200, 150, 120], 4, [255, 191, 153]],
  ];
  const ecarts: string[] = [];
  for (const transfert of ["arib-std-b67", "smpte2084"]) {
    const source = videoHdr(transfert, bandes.map(([, couleur, eclat]) => [couleur, eclat]));
    const servie = await contenuDe(await voir(await preparer(SETE, source)));
    expect(examiner(servie).image).toMatchObject({ codec_name: "h264", pix_fmt: "yuv420p", color_transfer: "bt709" });
    const lues = lireBandes(servie, bandes.length);
    for (const [i, [nom, couleur, , attendue = couleur]] of bandes.entries()) {
      if (lues[i].every((canal, c) => Math.abs(canal - attendue[c]) <= 8)) continue;
      ecarts.push(`${transfert}, ${nom} : ${lues[i]} au lieu de ${attendue}`);
    }
  }
  expect(ecarts).toEqual([]);
}, 60_000);

test("un fichier qui n'est pas une vidéo échoue avec la raison, et peut être renvoyé", async () => {
  await geste("POST", "voix");
  const liste = Buffer.from("#EXTM3U\n#EXTINF:1,\nlettres.sqlite\n#EXT-X-ENDLIST\n");
  const abimes: Buffer[] = [Buffer.from("pas une vidéo"), await photo("jpeg"), liste, video().subarray(0, 5000)];
  for (const contenu of abimes) {
    const fichier = await envoyer(SETE, contenu);
    await finir(fichier);
    const { etat, raison } = await trouver(fichier);
    expect(etat).toBe("echec");
    expect(raison).toContain("n’est pas une vidéo lisible");
    expect((await voir(fichier)).status).toBe(404);
    expect([dossier("videos"), dossier("videos-en-cours")]).toEqual([[], []]);
    const refus = await valider();
    expect(refus.statut).toBe(422);
    expect(refus.message).toContain("La vidéo de « Sète, » n’a pas pu être convertie");
  }
  expect((await admin.page(`/admin/amis/${ami.id}`)).html).toContain("échec de la conversion");
  await preparer(SETE);
  expect((await valider()).statut).toBe(200);
});

test("la validation attend la fin de l'envoi et de la conversion, qui ne bloque pas l'application", async () => {
  await geste("POST", "voix");
  conversion.baisser();
  const contenu = video();
  const [{ fichier }] = (await ancrer(SETE, contenu.length)).videos;
  const enEnvoi = await valider();
  expect(enEnvoi.statut).toBe(422);
  expect(enEnvoi.message).toContain("La vidéo de « Sète, » n’est pas encore arrivée");

  await deposer(fichier, 0, contenu);
  const enConversion = await valider();
  expect(enConversion.statut).toBe(422);
  expect(enConversion.message).toContain("en conversion");
  expect((await voir(fichier)).status).toBe(404);

  // Un arrêt du serveur ne perd rien : la conversion repart. Celle d'une vidéo retirée ne retient pas les autres.
  await app.redemarrer();
  const suivante = await envoyer(LYON, video());
  await geste("DELETE", `videos/${fichier}`);
  conversion.lever();
  await finir(suivante);
  expect(places((await valider()).videos)).toEqual([[LYON, "Lyon."]]);
  expect(dossier("videos")).toEqual([suivante]);
  expect(dossier("videos-en-cours")).toEqual([]);
});

test("la vidéo suit son mot ; s'il disparaît, la validation est refusée jusqu'à ce qu'elle soit replacée", async () => {
  const fichier = await preparer(SETE);
  const texte = "Sète ! Ma chère Camille,\n\nCet été, nous avons ri à « Sète » puis à Lyon.";
  expect(places((await enregistrer(texte)).videos)).toEqual([[texte.lastIndexOf("Sète"), "Sète"]]);
  expect(places((await enregistrer("Chère Camille,\n\nNous avons ri à Lyon.")).videos)).toEqual([[null, "Sète"]]);
  expect((await admin.page(`/admin/amis/${ami.id}`)).html).toContain("a perdu son mot");
  await geste("POST", "voix");
  const refus = await valider();
  expect(refus.statut).toBe(422);
  expect(refus.message).toContain("La vidéo de « Sète » a perdu son mot");
  await geste("PATCH", `videos/${fichier}`, { position: 0 });
  expect((await valider()).statut).toBe(200);
});

test("avant l'ouverture, toucher à une vidéo repasse en brouillon sans périmer la voix, et rien n'est servi", async () => {
  await geste("POST", "voix");
  await valider();
  const fichier = await preparer(SETE);
  expect(await etat()).toBe("brouillon");
  expect(await valider()).toMatchObject({ statut: 200, etatVoix: "a-jour" });
  await geste("PATCH", `videos/${fichier}`, { position: LYON });
  expect(await etat()).toBe("brouillon");
  await valider();

  app.regler("2026-12-25T09:59:59Z");
  expect((await recevoir(fichier)).status).toBe(404);
  expect((await app.visiteur().page(ami.chemin)).html).not.toContain(fichier);
  const inconnu = app.visiteur();
  expect((await inconnu.requete(adresse(`videos/${fichier}`))).status).toBe(401);
  expect((await inconnu.requete(adresse("videos"))).status).toBe(401);
  expect((await deposer(fichier, 0, video(), inconnu)).statut).toBe(401);

  app.regler(OUVERTURE);
  expect((await recevoir(fichier)).status).toBe(200);
  expect((await recevoir("..%2F..%2Flettres.sqlite")).status).toBe(404);
  expect((await app.visiteur().requete(`/l/${"A".repeat(43)}/videos/${fichier}`)).status).toBe(404);
});

test("après l'ouverture, changer une vidéo demande confirmation et l'ami garde celle de sa copie", async () => {
  const ancienne = await preparer(SETE);
  await geste("POST", "voix");
  await valider();
  app.regler(APRES_OUVERTURE);
  for (const refus of [await ancrer(SETE, 10), await geste("DELETE", `videos/${ancienne}`)]) {
    expect([refus.statut, refus.code]).toEqual([409, "confirmation"]);
  }
  const nouvelle = await preparer(SETE, video(), { confirmer: true });
  expect(await etat()).toBe("correction");
  expect((await recevoir(ancienne)).status).toBe(200);
  expect((await recevoir(nouvelle)).status).toBe(404);
  await valider();
  expect((await recevoir(ancienne)).status).toBe(404);
  expect((await recevoir(nouvelle)).status).toBe(200);
  expect(dossier("videos")).toEqual([nouvelle]);
});

test("repasser en brouillon ne touche ni à la voix, ni aux images, ni aux pauses, ni aux vidéos", async () => {
  const fichier = await preparer(SETE);
  await noter(
    await admin.requete(adresse(`images?position=${LYON}&revision=${revision}`), {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array(await photo("jpeg")),
    }),
  );
  await geste("POST", "pauses", { position: SETE, duree: 2 });
  await geste("POST", "voix");
  /** Tout ce que la lettre porte, sans son état ni sa révision. */
  const contenu = ({ statut, etat, revision, ...reste }: Record<string, unknown>) => reste;
  const validee = contenu(await valider());
  expect(validee).toMatchObject({ images: [{}], pauses: [{}], videos: [{ fichier }] });

  const avant = await geste("DELETE", "lettre/validation");
  expect(avant).toMatchObject({ statut: 200, etat: "brouillon" });
  expect(contenu(avant)).toEqual(validee);
  expect((await voir(fichier)).status).toBe(200);
  expect((await valider()).statut).toBe(200); // rien à refaire : la lettre se revalide telle quelle

  app.regler(APRES_OUVERTURE);
  const apres = await geste("DELETE", "lettre/validation", { confirmer: true });
  expect(apres).toMatchObject({ statut: 200, etat: "correction" });
  expect(contenu(apres)).toEqual(validee);
  expect((await recevoir(fichier)).status).toBe(200);
});

test("la vidéo se demande par plages", async () => {
  const fichier = await preparer(SETE);
  await geste("POST", "voix");
  await valider();
  app.regler(OUVERTURE);
  const entiere = await recevoir(fichier);
  expect(entiere.headers.get("accept-ranges")).toBe("bytes");
  const contenu = await contenuDe(entiere);
  for (const lire of [recevoir, voir]) {
    for (const [plage, debut, fin] of [
      ["bytes=0-1", 0, 1],
      ["bytes=100-", 100, contenu.length - 1],
      ["bytes=-50", contenu.length - 50, contenu.length - 1],
      ["bytes=10-999999999", 10, contenu.length - 1],
    ] as const) {
      const reponse = await lire(fichier, { range: plage });
      expect(reponse.status, plage).toBe(206);
      expect(reponse.headers.get("content-range"), plage).toBe(`bytes ${debut}-${fin}/${contenu.length}`);
      expect((await contenuDe(reponse)).equals(contenu.subarray(debut, fin + 1)), plage).toBe(true);
    }
    expect((await lire(fichier, { range: `bytes=${contenu.length}-` })).status).toBe(416);
  }
});

test("une copie restaurée dont l'original manque redemande la vidéo au lieu de la perdre en silence", async () => {
  const contenu = lourde();
  const [{ fichier }] = (await ancrer(SETE, contenu.length)).videos;
  await deposer(fichier, 0, contenu);
  conversion.baisser();
  const convertie = await envoyer(LYON, video());
  await app.arreter();
  rmSync(path.join(app.donnees, "videos-en-cours"), { recursive: true });
  conversion.lever();
  await app.lancer();
  expect(await trouver(fichier)).toMatchObject({ etat: "envoi", recu: 0 });
  await finir(convertie);
  expect(await trouver(convertie)).toMatchObject({ etat: "echec", raison: expect.stringContaining("Renvoie la vidéo") });
});

test("l'administration montre l'envoi, le reprend après une coupure ou un rechargement, puis montre la vidéo prête", async () => {
  conversion.baisser();
  navigateur = await chromium.launch();
  const page = await (await navigateur.newContext()).newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(`${app.url}/admin/connexion`);
  await page.locator("input[type=password]").fill(MOT_DE_PASSE);
  await page.keyboard.press("Enter");
  await page.waitForURL(`${app.url}/admin`);
  await page.goto(`${app.url}/admin/amis/${ami.id}`);

  const debuts: number[] = [];
  let coupee = true;
  await page.route("**/morceaux?*", (route) => {
    const debut = Number(new URL(route.request().url()).searchParams.get("debut"));
    if (debut && coupee) return route.abort();
    debuts.push(debut);
    return route.continue();
  });
  // Un vrai fichier : sa date est la même quand on le choisit de nouveau.
  const source = { nom: path.join(app.donnees, "souvenir.mov"), contenu: lourde() };
  writeFileSync(source.nom, source.contenu);

  await page.getByRole("button", { name: "Sète,", exact: true }).click();
  await page.getByLabel("Choisir une vidéo").setInputFiles(source.nom);
  await page.getByText("l’envoi reprendra tout seul").waitFor();
  const progression = page.getByRole("progressbar", { name: "Envoi de souvenir.mov" });
  expect(await progression.getAttribute("value")).toBe(`${MORCEAU}`);

  page.on("dialog", (dialogue) => dialogue.accept()); // « Quitter la page ? »
  await page.reload();
  await page.getByText("envoi interrompu à 45 %").waitFor();
  coupee = false;
  await page.getByLabel("Choisis de nouveau « souvenir.mov »").setInputFiles(source.nom);
  await page.getByText("en conversion").waitFor();
  expect(debuts).toEqual([0, MORCEAU, 2 * MORCEAU]);

  conversion.lever();
  await page.getByText("en conversion").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Sète,", exact: true }).click();
  await page.getByLabel("Vidéo ancrée sur Sète,").waitFor();
  await page.getByRole("button", { name: "Retirer la vidéo" }).click();
  await page.getByText("Vidéo retirée.").waitFor();
  expect(await lister()).toEqual([]);
}, 40_000);
