import { afterEach, beforeEach, expect, test } from "vitest";
import { Application, type Visiteur } from "./application";

// Numéros réservés à la fiction par l'Arcep (06 39 98 xx xx).
let app: Application;
let admin: Visiteur;
beforeEach(async () => {
  app = await Application.demarrer();
  admin = await app.administrateur();
});
afterEach(() => app.nettoyer());

test("l'administrateur ajoute, modifie et retire un ami", async () => {
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "  Camille ", numero: "06 39 98 00 01" });
  expect(ajout.status).toBe(200);
  const { id, lien } = await ajout.json();

  let tableau = (await admin.page("/admin")).html;
  expect(tableau).toContain("Camille");
  expect(tableau).toContain("+33 6 39 98 00 01");

  const modification = await admin.envoyer("PATCH", `/api/admin/amis/${id}`, {
    prenom: "Camille B.",
    numero: "+33 6 39 98 00 02",
  });
  expect(modification.status).toBe(200);
  tableau = (await admin.page("/admin")).html;
  expect(tableau).toContain("Camille B.");
  expect(tableau).toContain("+33 6 39 98 00 02");
  expect(tableau).not.toContain("+33 6 39 98 00 01");
  // Corriger une fiche ne casse pas un lien déjà envoyé.
  expect((await admin.page(`/admin/amis/${id}`)).html).toContain(lien);

  expect((await admin.envoyer("DELETE", `/api/admin/amis/${id}`)).status).toBe(200);
  expect((await admin.page("/admin")).html).not.toContain("Camille");
  expect((await admin.page(`/admin/amis/${id}`)).statut).toBe(404);
  expect((await app.visiteur().page(new URL(lien).pathname)).statut).toBe(404);
});

test("les écritures courantes d'un numéro sont comprises", async () => {
  const ecritures = [
    ["0639980001", "+33 6 39 98 00 01"],
    ["06.39.98.00.02", "+33 6 39 98 00 02"],
    ["0033 6 39 98 00 03", "+33 6 39 98 00 03"],
    ["+33 (0)6 39 98 00 04", "+33 6 39 98 00 04"],
    ["+44 7400 123456", "+44 7400 123456"],
  ];
  for (const [saisie, affiche] of ecritures) {
    const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Ami", numero: saisie });
    expect(ajout.status, saisie).toBe(200);
    expect((await admin.page("/admin")).html, saisie).toContain(affiche);
  }
});

test("un numéro mal formé est refusé avec une explication, et rien n'est enregistré", async () => {
  for (const numero of ["", "06 39 98 00", "06 39 98 00 011", "bonjour", "+33 6 39 98 00", "0639980001 ou 0639980002"]) {
    const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Refusé", numero });
    expect(ajout.status, numero).toBe(422);
    expect((await ajout.json()).message, numero).toContain("numéro");
  }
  expect((await admin.page("/admin")).html).not.toContain("Refusé");

  const { id } = await (
    await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" })
  ).json();
  expect((await admin.envoyer("PATCH", `/api/admin/amis/${id}`, { prenom: "Camille", numero: "12" })).status).toBe(422);
  expect((await admin.page("/admin")).html).toContain("+33 6 39 98 00 01");
});

test("un ami sans prénom est refusé", async () => {
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "  ", numero: "0639980001" });
  expect(ajout.status).toBe(422);
  expect((await ajout.json()).message).toContain("prénom");
});

test("chaque ami a un lien personnel long et différent", async () => {
  const liens = [];
  for (let i = 0; i < 3; i++) {
    const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Ami", numero: "0639980001" });
    liens.push((await ajout.json()).lien);
  }
  expect(new Set(liens).size).toBe(3);
  // 43 caractères en base64url : 256 bits de hasard.
  for (const lien of liens) expect(lien).toMatch(/^https:\/\/lettre\.example\/l\/[\w-]{43}$/);
});
