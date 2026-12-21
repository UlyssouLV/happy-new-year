import { afterEach, beforeEach, expect, test } from "vitest";
import { Application } from "./application";

let app: Application;
beforeEach(async () => {
  app = await Application.demarrer();
});
afterEach(() => app.nettoyer());

test("sans session, les pages d'administration renvoient à la connexion", async () => {
  for (const chemin of ["/admin", "/admin/amis/1", "/admin/amis/1/apercu"]) {
    const reponse = await app.visiteur().requete(chemin);
    expect(reponse.status, chemin).toBe(307);
    expect(reponse.headers.get("location"), chemin).toBe("/admin/connexion");
  }
});

test("sans session, aucune requête d'administration n'est acceptée", async () => {
  const requetes = [
    ["POST", "/api/admin/amis"],
    ["PATCH", "/api/admin/amis/1"],
    ["DELETE", "/api/admin/amis/1"],
    ["PUT", "/api/admin/amis/1/lettre"],
    ["POST", "/api/admin/amis/1/lettre/validation"],
    ["DELETE", "/api/admin/amis/1/lettre/validation"],
    ["POST", "/api/admin/amis/1/voix"],
    ["PATCH", "/api/admin/amis/1/envoi"],
    ["POST", "/api/admin/whatsapp/liaison"],
    ["POST", "/api/admin/amis/1/envoi/manuel"],
    ["POST", "/api/admin/envois/reprise"],
  ];
  for (const [methode, chemin] of requetes) {
    const reponse = await app.visiteur().envoyer(methode, chemin, { prenom: "Intrus", numero: "0639980001" });
    expect(reponse.status, `${methode} ${chemin}`).toBe(401);
  }
  expect((await app.visiteur().requete("/api/admin/envois/alertes")).status).toBe(401);
  const admin = await app.administrateur();
  expect((await admin.page("/admin")).html).not.toContain("Intrus");
});

test("le bon mot de passe ouvre l'administration, la déconnexion la referme", async () => {
  const admin = app.visiteur();
  const connexion = await admin.connexion();
  expect(connexion.status).toBe(200);
  const cookie = connexion.headers.get("set-cookie")!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/Secure/i);
  expect(cookie).toMatch(/SameSite=lax/i);
  expect((await admin.page("/admin")).statut).toBe(200);

  const session = cookie.split(";")[0];
  expect((await admin.envoyer("POST", "/api/admin/deconnexion")).status).toBe(200);
  const rejouee = await app.visiteur().requete("/admin", { headers: { cookie: session } });
  expect(rejouee.status).toBe(307);
});

test("la session expire", async () => {
  const admin = await app.administrateur();
  app.regler("2027-06-01T10:00:00Z");
  expect((await admin.page("/admin")).statut).toBe(307);
});

test("un mauvais mot de passe est refusé, et les essais sont limités puis rouverts", async () => {
  const intrus = app.visiteur("203.0.113.7");
  for (let essai = 0; essai < 5; essai++) {
    expect((await intrus.connexion("mauvais")).status).toBe(401);
  }
  // Même le bon mot de passe attend : sinon la limite renseignerait l'attaquant.
  expect((await intrus.connexion()).status).toBe(429);
  expect((await intrus.page("/admin")).statut).toBe(307);

  // L'auteur, depuis une autre adresse, n'est pas bloqué.
  expect((await app.visiteur("198.51.100.4").connexion()).status).toBe(200);

  app.regler("2026-12-20T09:16:00Z");
  expect((await intrus.connexion()).status).toBe(200);
});

test("inventer son adresse ne contourne pas la limite", async () => {
  for (let essai = 0; essai < 5; essai++) {
    await app.visiteur(`10.0.0.${essai}, 203.0.113.7`).connexion("mauvais");
  }
  expect((await app.visiteur("10.0.0.99, 203.0.113.7").connexion()).status).toBe(429);
});

test("une requête d'un autre site, sans JSON déclaré, est refusée", async () => {
  const admin = await app.administrateur();
  const reponse = await admin.requete("/api/admin/amis", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: JSON.stringify({ prenom: "Intrus", numero: "0639980001" }),
  });
  expect(reponse.status).toBe(415);
});

test("une configuration dangereuse empêche le démarrage", async () => {
  const dangers = [
    ["ADMIN_MOT_DE_PASSE", ""],
    ["ADMIN_MOT_DE_PASSE", "court"],
    ["OUVERTURE", "bientôt"],
    ["OUVERTURE", "2026-12-25T11:00"], // sans fuseau, l'heure serait ambiguë
  ];
  for (const [nom, valeur] of dangers) {
    await expect(Application.demarrer(undefined, { [nom]: valeur }), `${nom}=${valeur}`).rejects.toThrow(nom);
  }
});
