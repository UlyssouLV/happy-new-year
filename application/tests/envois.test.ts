import path from "node:path";
import { setTimeout as attendre } from "node:timers/promises";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Application, OUVERTURE, type Visiteur } from "./application";

let app: Application;
let admin: Visiteur;
beforeEach(async () => {
  app = await Application.demarrer();
  admin = await app.administrateur();
});
afterEach(() => app.nettoyer());

type Ami = { id: number; lien: string };
let compteur = 0;

async function ajouter(prenom: string, numero = `06399800${String(10 + (compteur++ % 90))}`): Promise<Ami> {
  return (await admin.envoyer("POST", "/api/admin/amis", { prenom, numero })).json();
}

async function valider({ id }: Ami) {
  await admin.envoyer("PUT", `/api/admin/amis/${id}/lettre`, { texte: "Une lettre.", revision: 0 });
  await admin.envoyer("POST", `/api/admin/amis/${id}/voix`, { revision: 1 });
  const reponse = await admin.envoyer("POST", `/api/admin/amis/${id}/lettre/validation`, { revision: 2 });
  expect(reponse.status).toBe(200);
}

async function ajouterValide(prenom: string, numero?: string) {
  const ami = await ajouter(prenom, numero);
  await valider(ami);
  return ami;
}

const modifier = ({ id }: Ami, envoi: { heure?: string; message?: string }) =>
  admin.envoyer("PATCH", `/api/admin/amis/${id}/envoi`, envoi);

const decoder = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");

/** Les cases de la ligne d'un ami, telles qu'on les lit : prénom, numéro, heure, envoi, lettre, première ouverture. */
async function ligne(prenom: string) {
  const { html } = await admin.page("/admin");
  const lignes = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, contenu]) =>
    [...contenu.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, texte]) => decoder(texte.replace(/<[^>]+>/g, ""))),
  );
  return lignes.find(([nom]) => nom === prenom)!;
}
const heure = async (prenom: string) => (await ligne(prenom))[2];
const envoi = async (prenom: string) => (await ligne(prenom))[3];

/** Le message que l'administrateur lit sur la fiche. */
async function messageAffiche({ id }: Ami) {
  const { html } = await admin.page(`/admin/amis/${id}`);
  return decoder(/<textarea[^>]*name="message"[^>]*>([\s\S]*?)<\/textarea>/.exec(html)![1]);
}

/** L'alerte en tête d'une page d'administration, sans ses balises. Vide : tout va bien. */
async function alerte(chemin = "/admin") {
  const { html } = await admin.page(chemin);
  const bloc = /<div class="avertissement" role="alert"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
  return decoder(bloc.replace(/<[^>]+>/g, ""));
}
const reprendre = async () => expect((await admin.envoyer("POST", "/api/admin/envois/reprise")).status).toBe(200);
const moiMeme = ({ id }: Ami) => admin.envoyer("POST", `/api/admin/amis/${id}/envoi/manuel`);

const recus = () => app.whatsapp.messages.map(({ numero }) => numero);

/** Laisse au processus d'envoi le temps de plusieurs tours : s'il devait envoyer, il l'aurait fait. */
const laisserTourner = () => attendre(1200);

const jusqua = (verifier: () => unknown) => vi.waitFor(verifier, { timeout: 8000, interval: 50 });

function demarrerRelie() {
  app.whatsapp.dejaRelie();
  app.lancerExpediteur();
}

test("le premier envoi est proposé à l'ouverture, les suivants toutes les 20 minutes, et l'heure se modifie", async () => {
  await ajouter("Camille", "0639980001");
  await ajouter("Dominique");
  const alix = await ajouter("Alix");
  expect((await ligne("Camille")).slice(0, 4)).toEqual([
    "Camille",
    "+33 6 39 98 00 01",
    "25 déc. 2026, 11:00",
    "Prévu",
  ]);
  expect(await heure("Dominique")).toBe("25 déc. 2026, 11:20");
  expect(await heure("Alix")).toBe("25 déc. 2026, 11:40");

  expect((await modifier(alix, { heure: "2026-12-25T18:05" })).status).toBe(200);
  expect(await heure("Alix")).toBe("25 déc. 2026, 18:05");
  await ajouter("Sacha");
  expect(await heure("Sacha")).toBe("25 déc. 2026, 18:25");
});

test("une heure passée ou illisible est refusée, à l'heure de Paris, été compris", async () => {
  const camille = await ajouter("Camille"); // il est 10 h à Paris, le 20 décembre
  for (const fausse of ["2026-12-20T09:59", "demain", "", "2026-02-30T10:00"]) {
    const refus = await modifier(camille, { heure: fausse });
    expect(refus.status, fausse).toBe(422);
    expect((await refus.json()).message, fausse).toContain("heure");
  }
  expect(await heure("Camille")).toBe("25 déc. 2026, 11:00");
  for (const [saisie, lue] of [
    ["2026-12-20T10:01", "20 déc. 2026, 10:01"],
    ["2027-07-14T10:00", "14 juil. 2027, 10:00"],
  ]) {
    expect((await modifier(camille, { heure: saisie })).status).toBe(200);
    expect(await heure("Camille")).toBe(lue);
  }
});

test("le tableau n'a pas de limite de nombre", async () => {
  for (let i = 0; i < 60; i++) await ajouter(`Ami ${i}`);
  // 59 envois plus tard : 19 h 40 de plus.
  expect(await heure("Ami 59")).toBe("26 déc. 2026, 06:40");
});

test("le message type porte le prénom et le lien, et se modifie pour chaque ami", async () => {
  const camille = await ajouter("Camille");
  const alix = await ajouter("Alix");
  expect(await messageAffiche(camille)).toContain("Camille");
  expect(await messageAffiche(camille)).toContain(camille.lien);

  const sien = `Coucou toi !\n${camille.lien}`;
  expect((await modifier(camille, { message: sien })).status).toBe(200);
  expect(await messageAffiche(camille)).toBe(sien);
  expect(await messageAffiche(alix)).toContain("Alix");

  // Sans son lien, ou avec celui d'un autre, le message ne servirait à rien.
  for (const message of ["Coucou toi !", `Coucou ${alix.lien}`]) {
    const refus = await modifier(camille, { message });
    expect(refus.status).toBe(422);
    expect((await refus.json()).message).toContain("lien");
  }
  expect(await messageAffiche(camille)).toBe(sien);

  // Effacé, il redevient le message type.
  await modifier(camille, { message: " " });
  expect(await messageAffiche(camille)).toContain("Camille");
});

test("l'administrateur relie WhatsApp par QR code et voit s'il est connecté, même après un redémarrage", async () => {
  const etat = async () => /data-whatsapp="([^"]*)"/.exec((await admin.page("/admin")).html)?.[1];
  const qr = async () => (await admin.page("/admin")).html.includes("data:image/png;base64,");
  expect(await etat()).toBe("muet"); // le processus d'envoi ne tourne pas

  app.lancerExpediteur();
  await jusqua(async () => expect(await etat()).toBe("a-relier"));
  expect(await qr()).toBe(false);

  expect((await admin.envoyer("POST", "/api/admin/whatsapp/liaison")).status).toBe(200);
  await jusqua(async () => expect(await qr()).toBe(true));
  app.whatsapp.scanner();
  await jusqua(async () => expect(await etat()).toBe("connecte"));
  expect(await qr()).toBe(false);
  expect((await admin.envoyer("POST", "/api/admin/whatsapp/liaison")).status).toBe(409);

  await app.arreterExpediteur();
  app.regler("2026-12-20T09:01:00Z");
  expect(await etat()).toBe("muet");
  app.lancerExpediteur();
  await jusqua(async () => expect(await etat()).toBe("connecte"));

  app.whatsapp.couper();
  await jusqua(async () => expect(await etat()).toBe("connexion"));
});

test("chaque ami reçoit son message à son heure, une seule fois", async () => {
  const camille = await ajouterValide("Camille", "0639980001");
  const alix = await ajouterValide("Alix", "0639980002");
  await modifier(alix, { message: `Pour Alix : ${alix.lien}` });
  demarrerRelie();

  app.regler("2026-12-25T09:59:59Z");
  await laisserTourner();
  expect(recus()).toEqual([]);

  app.regler(OUVERTURE);
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
  expect(recus()).toEqual(["+33639980001"]);
  expect(app.whatsapp.messages[0].texte).toContain("Camille");
  expect(app.whatsapp.messages[0].texte).toContain(camille.lien);
  expect(await envoi("Alix")).toBe("Prévu");

  app.regler("2026-12-25T10:20:00Z");
  await jusqua(async () => expect(await envoi("Alix")).toBe("Envoyé"));
  expect(app.whatsapp.messages[1]).toEqual({ numero: "+33639980002", texte: `Pour Alix : ${alix.lien}` });

  app.regler("2026-12-25T20:00:00Z");
  await laisserTourner();
  expect(recus()).toHaveLength(2);
  // Parti, il ne se reprogramme plus.
  expect((await modifier(camille, { heure: "2026-12-26T11:00" })).status).toBe(409);
});

test("un redémarrage juste avant ou juste après l'envoi ne double ni ne perd un message", async () => {
  await ajouterValide("Camille", "0639980001");
  demarrerRelie();
  await jusqua(async () => expect((await admin.page("/admin")).html).toContain('data-whatsapp="connecte"'));
  await app.arreterExpediteur("SIGKILL");

  app.regler(OUVERTURE);
  app.lancerExpediteur();
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));

  await app.arreterExpediteur("SIGKILL");
  app.lancerExpediteur();
  await laisserTourner();
  expect(recus()).toEqual(["+33639980001"]);
  expect(await envoi("Camille")).toBe("Envoyé");
});

test("une panne au milieu d'un envoi le laisse incertain : il n'est pas relancé, même des heures après", async () => {
  await ajouterValide("Camille", "0639980001");
  app.whatsapp.repondre = () => "silence";
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(() => expect(recus()).toHaveLength(1));
  expect(await envoi("Camille")).toBe("Envoi en cours");
  await app.arreterExpediteur("SIGKILL");

  app.whatsapp.repondre = () => ({ recu: true });
  app.regler("2026-12-25T15:00:00Z");
  app.lancerExpediteur();
  await jusqua(async () => expect(await envoi("Camille")).toContain("Incertain"));
  await laisserTourner();
  expect(recus()).toHaveLength(1);
});

test("une livraison pendant un envoi attend sa réponse", async () => {
  await ajouterValide("Camille");
  let confirmer = () => {};
  app.whatsapp.repondre = () => new Promise((suite) => (confirmer = () => suite({ recu: true })));
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(() => expect(recus()).toHaveLength(1));
  const arret = app.arreterExpediteur();
  await attendre(300);
  confirmer();
  await arret;
  expect(await envoi("Camille")).toBe("Envoyé");
});

test("une lettre non validée est retenue et signalée, les suivantes partent, et une nouvelle heure la relance", async () => {
  const camille = await ajouter("Camille", "0639980001");
  await ajouterValide("Alix", "0639980002");
  demarrerRelie();
  app.regler(OUVERTURE);
  await jusqua(async () => expect(await envoi("Camille")).toContain("Retenu"));
  app.regler("2026-12-25T10:20:00Z");
  await jusqua(async () => expect(await envoi("Alix")).toBe("Envoyé"));

  // La valider ne suffit pas à la faire partir : l'administrateur choisit l'heure.
  await valider(camille);
  await laisserTourner();
  expect(recus()).toEqual(["+33639980002"]);
  expect((await modifier(camille, { heure: "2026-12-25T12:00" })).status).toBe(200);
  app.regler("2026-12-25T11:00:00Z");
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
  expect(recus()).toEqual(["+33639980002", "+33639980001"]);
});

test("une lettre repassée en brouillon avant son heure est retenue", async () => {
  const camille = await ajouterValide("Camille");
  const retrait = await admin.envoyer("DELETE", `/api/admin/amis/${camille.id}/lettre/validation`, { revision: 2 });
  expect(retrait.status).toBe(200);
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(async () => expect(await envoi("Camille")).toContain("Retenu"));
  expect(recus()).toEqual([]);
});

test("modifier une lettre validée avant son heure la retient", async () => {
  const camille = await ajouterValide("Camille");
  await admin.envoyer("PUT", `/api/admin/amis/${camille.id}/lettre`, { texte: "Autre texte.", revision: 2 });
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(async () => expect(await envoi("Camille")).toContain("Retenu"));
  expect(recus()).toEqual([]);
});

test("après un arrêt, les envois en retard reprennent dans l'ordre, espacés de 20 minutes", async () => {
  for (const [rang, prenom] of ["Camille", "Alix", "Sacha"].entries()) {
    await ajouterValide(prenom, `063998000${rang + 1}`);
  }
  const attendus = ["+33639980001", "+33639980002", "+33639980003"];
  app.regler("2026-12-25T14:07:00Z"); // quatre heures de panne
  demarrerRelie();
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
  for (const [avant, apres, nombre] of [
    ["14:26:59", "14:27:00", 2],
    ["14:46:59", "14:47:00", 3],
  ] as const) {
    app.regler(`2026-12-25T${avant}Z`);
    await laisserTourner();
    expect(recus()).toEqual(attendus.slice(0, nombre - 1));
    app.regler(`2026-12-25T${apres}Z`);
    await jusqua(() => expect(recus()).toEqual(attendus.slice(0, nombre)));
  }
});

test("une coupure de WhatsApp fait attendre les envois, sans les perdre", async () => {
  await ajouterValide("Camille");
  app.whatsapp.couper();
  demarrerRelie();
  app.regler(OUVERTURE);
  await laisserTourner();
  expect(recus()).toEqual([]);
  app.whatsapp.couper(false);
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
});

test("un message refusé par WhatsApp est un échec expliqué, et une nouvelle heure permet de réessayer", async () => {
  const camille = await ajouterValide("Camille");
  app.whatsapp.repondre = () => ({ refus: "ce numéro n’a pas WhatsApp" });
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(async () => expect(await envoi("Camille")).toBe("Échec : ce numéro n’a pas WhatsApp"));
  await laisserTourner();
  expect(recus()).toHaveLength(1);

  app.whatsapp.repondre = () => ({ recu: true });
  await modifier(camille, { heure: "2026-12-25T12:00" });
  await reprendre();
  app.regler("2026-12-25T11:00:00Z");
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
});

test("le tableau suit chaque message : envoyé, distribué, lu", async () => {
  await ajouterValide("Camille", "0639980001");
  demarrerRelie();
  app.regler(OUVERTURE);
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
  app.whatsapp.accuser("+33639980001", "distribue");
  await jusqua(async () => expect(await envoi("Camille")).toBe("Distribué"));
  app.whatsapp.accuser("+33639980001", "lu");
  await jusqua(async () => expect(await envoi("Camille")).toBe("Lu"));
  // Un accusé en retard ou répété ne fait pas reculer.
  app.whatsapp.accuser("+33639980001", "distribue");
  await laisserTourner();
  expect(await envoi("Camille")).toBe("Lu");
  expect(await alerte()).toBe("");
});

test("un envoi en échec suspend la file, s'affiche partout, et la reprise garde l'espacement", async () => {
  const camille = await ajouterValide("Camille", "0639980001");
  await ajouterValide("Alix", "0639980002");
  await ajouterValide("Sacha", "0639980003");
  app.whatsapp.repondre = ({ numero }) => (numero.endsWith("1") ? { refus: "ce numéro n’a pas WhatsApp" } : { recu: true });
  demarrerRelie();
  app.regler(OUVERTURE);
  await jusqua(async () => expect(await envoi("Camille")).toContain("Échec"));
  for (const chemin of ["/admin", `/admin/amis/${camille.id}`]) {
    expect(await alerte(chemin), chemin).toContain("La file des envois est suspendue");
    expect(await alerte(chemin), chemin).toContain("Camille n’est pas parti : ce numéro n’a pas WhatsApp");
  }
  // Qui n'est pas connecté n'en sait rien.
  expect((await app.visiteur().page("/admin/connexion")).html).not.toContain("suspendue");

  // Ni l'heure des suivants, ni un redémarrage ne la relancent.
  app.regler("2026-12-25T12:00:00Z");
  await app.arreterExpediteur();
  app.lancerExpediteur();
  await laisserTourner();
  expect(recus()).toEqual(["+33639980001"]);
  expect(await envoi("Alix")).toBe("Prévu");

  await reprendre();
  expect(await alerte()).toBe("");
  await jusqua(async () => expect(await envoi("Alix")).toBe("Envoyé"));
  app.regler("2026-12-25T12:19:59Z");
  await laisserTourner();
  expect(recus()).toHaveLength(2);
  app.regler("2026-12-25T12:20:00Z");
  await jusqua(async () => expect(await envoi("Sacha")).toBe("Envoyé"));
  expect(await envoi("Camille")).toContain("Échec");
  expect(recus()).toEqual(["+33639980001", "+33639980002", "+33639980003"]);
});

test("une session déconnectée suspend la file : relier ne suffit pas, il faut la reprendre", async () => {
  const camille = await ajouterValide("Camille", "0639980001");
  demarrerRelie();
  await jusqua(async () => expect(await alerte()).toBe(""));
  app.whatsapp.deconnecter();
  await jusqua(async () => expect(await alerte()).toContain("WhatsApp s’est déconnecté"));
  expect(await alerte(`/admin/amis/${camille.id}`)).toContain("WhatsApp n’est pas connecté");

  app.whatsapp.dejaRelie();
  app.regler(OUVERTURE);
  await jusqua(async () => expect(await alerte()).not.toContain("n’est pas connecté"));
  await laisserTourner();
  expect(recus()).toEqual([]);
  expect(await alerte()).toContain("La file des envois est suspendue");
  await reprendre();
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));
});

test("une session perdue pendant un arrêt, comme après une restauration, suspend la file", async () => {
  await ajouterValide("Camille");
  demarrerRelie();
  await jusqua(async () => expect(await alerte()).toBe(""));
  await app.arreterExpediteur();
  app.whatsapp.deconnecter();
  app.lancerExpediteur();
  await jusqua(async () => expect(await alerte()).toContain("WhatsApp s’est déconnecté"));
});

test("un processus d'envoi arrêté ou une coupure qui dure s'affichent partout", async () => {
  const camille = await ajouter("Camille");
  expect(await alerte(`/admin/amis/${camille.id}`)).toContain("processus d’envoi est arrêté");
  demarrerRelie();
  await jusqua(async () => expect(await alerte()).toBe(""));
  app.whatsapp.couper();
  await jusqua(async () => expect((await admin.page("/admin")).html).toContain('data-whatsapp="connexion"'));
  expect(await alerte()).toBe("");
  app.regler("2026-12-20T09:01:30Z");
  await jusqua(async () => expect(await alerte()).toContain("ne répond plus"));
  app.whatsapp.couper(false);
  await jusqua(async () => expect(await alerte()).toBe(""));
});

test("un envoi incertain suspend la file, n'est pas relancé par la reprise, et un accusé lève le doute", async () => {
  await ajouterValide("Camille", "0639980001");
  await ajouterValide("Alix", "0639980002");
  app.whatsapp.repondre = () => "silence";
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(() => expect(recus()).toHaveLength(1));
  await app.arreterExpediteur("SIGKILL");
  app.whatsapp.repondre = () => ({ recu: true });
  app.regler("2026-12-25T10:30:00Z");
  app.lancerExpediteur();
  await jusqua(async () => expect(await alerte()).toContain("Camille est peut-être parti"));
  await laisserTourner();
  expect(recus()).toHaveLength(1);

  await reprendre();
  await jusqua(async () => expect(await envoi("Alix")).toBe("Envoyé"));
  expect(await envoi("Camille")).toContain("Incertain");
  expect(recus()).toEqual(["+33639980001", "+33639980002"]);

  app.whatsapp.accuser("+33639980001", "distribue");
  await jusqua(async () => expect(await envoi("Camille")).toBe("Distribué"));
});

test("« Envoyer moi-même » retire l'ami de la file et donne WhatsApp avec son numéro et son message", async () => {
  const camille = await ajouter("Camille", "0639980001");
  // Sans validation, le lien ne part pas, même à la main.
  expect((await moiMeme(camille)).status).toBe(409);
  expect(await envoi("Camille")).toBe("Prévu");

  await valider(camille);
  const message = `Coucou & à toi ! 100 %\n${camille.lien}`;
  await modifier(camille, { message });
  await ajouterValide("Alix", "0639980002");
  const reponse = await moiMeme(camille);
  expect(reponse.status).toBe(200);
  const adresse = new URL((await reponse.json()).adresse);
  expect(adresse.origin + adresse.pathname).toBe("https://wa.me/33639980001");
  expect(adresse.searchParams.get("text")).toBe(message);
  expect(await envoi("Camille")).toBe("Envoi par toi-même");
  expect((await modifier(camille, { heure: "2026-12-26T11:00" })).status).toBe(409);

  demarrerRelie();
  app.regler("2026-12-25T10:20:00Z");
  await jusqua(async () => expect(await envoi("Alix")).toBe("Envoyé"));
  await laisserTourner();
  expect(recus()).toEqual(["+33639980002"]);
  // WhatsApp a déjà celui d'Alix.
  const alix = { id: camille.id + 1, lien: "" };
  expect((await moiMeme(alix)).status).toBe(409);
});

test("un message en route ne s'envoie pas à la main, sauf si le processus d'envoi est mort avec lui", async () => {
  const camille = await ajouterValide("Camille", "0639980001");
  app.whatsapp.repondre = () => "silence";
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoi en cours"));
  expect((await moiMeme(camille)).status).toBe(409);

  await app.arreterExpediteur("SIGKILL");
  app.regler("2026-12-25T10:05:00Z");
  expect((await moiMeme(camille)).status).toBe(200);
  app.lancerExpediteur();
  await laisserTourner();
  expect(recus()).toHaveLength(1);
  expect(await envoi("Camille")).toBe("Envoi par toi-même");
});

test("un ami ajouté après le 25 décembre reçoit sa lettre, qui s'ouvre aussitôt", async () => {
  await ajouterValide("Camille");
  app.regler(OUVERTURE);
  demarrerRelie();
  await jusqua(async () => expect(await envoi("Camille")).toBe("Envoyé"));

  app.regler("2026-12-28T09:00:30Z");
  const alix = await ajouterValide("Alix", "0639980002");
  // 20 minutes après le dernier envoi serait déjà passé : l'heure proposée reste à venir.
  expect(await heure("Alix")).toBe("28 déc. 2026, 10:21");
  app.regler("2026-12-28T09:21:00Z");
  await jusqua(async () => expect(await envoi("Alix")).toBe("Envoyé"));
  expect(app.whatsapp.messages[1].numero).toBe("+33639980002");
  expect((await app.visiteur().page(new URL(alix.lien).pathname)).html).toContain("Une lettre.");
});

test("les amis inscrits avant l'arrivée des envois reçoivent chacun leur heure", async () => {
  for (const prenom of ["Camille", "Alix", "Sacha"]) await ajouter(prenom);
  await app.arreter();
  const ancienne = new Database(path.join(app.donnees, "lettres.sqlite"));
  ancienne.exec(
    `DROP TABLE envois; DROP TABLE whatsapp; DROP TABLE pauses; ALTER TABLE copies_validees DROP COLUMN pauses;
     DROP TABLE videos; ALTER TABLE copies_validees DROP COLUMN videos; DROP TABLE mise_a_jour_ratee;
     PRAGMA user_version = 3`,
  );
  ancienne.close();

  await app.lancer();
  expect(await heure("Camille")).toBe("25 déc. 2026, 11:00");
  expect(await heure("Alix")).toBe("25 déc. 2026, 11:20");
  expect(await heure("Sacha")).toBe("25 déc. 2026, 11:40");
});
