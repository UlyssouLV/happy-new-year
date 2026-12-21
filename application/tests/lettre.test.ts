import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, OUVERTURE, type Visiteur } from "./application";

let app: Application;
let admin: Visiteur;
let ami: { id: number; chemin: string };
beforeEach(async () => {
  app = await Application.demarrer();
  admin = await app.administrateur();
  ami = await ajouter("Camille");
});
afterEach(() => app.nettoyer());

async function ajouter(prenom: string) {
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom, numero: "0639980001" });
  const { id, lien } = await ajout.json();
  return { id, chemin: new URL(lien).pathname };
}

const enregistrer = (texte: string, revision: number, options = {}) =>
  admin.envoyer("PUT", `/api/admin/amis/${ami.id}/lettre`, { texte, revision, ...options });

const valider = (revision: number) => admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision });

const repasserEnBrouillon = (revision: number, options = {}) =>
  admin.envoyer("DELETE", `/api/admin/amis/${ami.id}/lettre/validation`, { revision, ...options });

/** Génère la voix puis valide. La génération compte comme une modification : elle augmente la révision de 1. */
async function genererEtValider(revision: number, options = {}) {
  const voix = await admin.envoyer("POST", `/api/admin/amis/${ami.id}/voix`, { revision, ...options });
  expect(voix.status).toBe(200);
  return valider(revision + 1);
}

/** Ce que reçoit l'ami, sans cookie. */
const lire = () => app.visiteur().page(ami.chemin);

/** Le texte que l'administrateur retrouve dans la zone de saisie, décodé comme le fait un navigateur. */
async function texteRetrouve() {
  const { html } = await admin.page(`/admin/amis/${ami.id}`);
  const brut = /<textarea[^>]*>([\s\S]*?)<\/textarea>/.exec(html)![1];
  return brut
    .replace(/^\n/, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");
}

async function etatAffiche() {
  const { html } = await admin.page(`/admin/amis/${ami.id}`);
  return /data-etat="([^"]*)"/.exec(html)?.[1];
}

test("le texte est conservé sans perte entre deux visites, même après un redémarrage", async () => {
  const texte = "\n  Chère Camille,\n\n\tL’été à Sète… <b>« 2026 »</b> & \"nous\" ; c'était 🎄👩‍👩‍👧 !\n\n";
  expect((await enregistrer(texte, 0)).status).toBe(200);
  expect(await texteRetrouve()).toBe(texte);
  await app.redemarrer();
  expect(await texteRetrouve()).toBe(texte);
});

test("un onglet resté ouvert n'écrase pas un texte plus récent", async () => {
  await enregistrer("Version récente", 0);
  const ancien = await enregistrer("Vieil onglet", 0);
  expect(ancien.status).toBe(409);
  expect((await ancien.json()).code).toBe("conflit");
  expect(await texteRetrouve()).toBe("Version récente");
});

test("avant l'ouverture, l'ami voit la date d'ouverture et rien de la lettre", async () => {
  await enregistrer("Un secret bien gardé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  app.regler("2026-12-25T09:59:59Z");
  const { statut, html } = await lire();
  expect(statut).toBe(200);
  expect(html).toContain("vendredi 25 décembre 2026 à 11 h");
  expect(html).not.toContain("secret");
  expect(html).not.toContain("Camille");
});

test("à l'ouverture, l'ami lit sa lettre", async () => {
  await enregistrer("Un secret bien gardé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  app.regler(OUVERTURE);
  expect((await lire()).html).toContain("Un secret bien gardé");
});

test("l'heure d'ouverture se règle dans la configuration", async () => {
  const autre = await Application.demarrer("2026-12-31T22:00:00Z", { OUVERTURE: "2027-01-01T00:20:00+01:00" });
  try {
    const ajout = await (await autre.administrateur()).envoyer("POST", "/api/admin/amis", {
      prenom: "Camille",
      numero: "0639980001",
    });
    const { lien } = await ajout.json();
    expect((await autre.visiteur().page(new URL(lien).pathname)).html).toContain("vendredi 1er janvier 2027 à 0 h 20");
  } finally {
    await autre.nettoyer();
  }
});

test("après l'ouverture, un brouillon jamais validé reste invisible", async () => {
  await enregistrer("Un brouillon", 0);
  app.regler(APRES_OUVERTURE);
  const { statut, html } = await lire();
  expect(statut).toBe(200);
  expect(html).not.toContain("brouillon");
  expect(html).not.toContain("Camille");
});

test("une lettre vide ne se valide pas", async () => {
  await enregistrer(" \n ", 0);
  const refus = await valider(1);
  expect(refus.status).toBe(422);
  expect((await refus.json()).message).toContain("vide");
  expect(await etatAffiche()).toBe("brouillon");
});

test("on ne valide que le texte que l'on a sous les yeux", async () => {
  await enregistrer("Premier texte", 0);
  await enregistrer("Second texte", 1);
  expect((await valider(1)).status).toBe(409);
  expect(await etatAffiche()).toBe("brouillon");
});

test("avant l'ouverture, modifier une lettre validée la repasse en brouillon", async () => {
  await enregistrer("Texte validé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  expect(await etatAffiche()).toBe("validee");

  // Enregistrer sans rien changer n'annule rien.
  expect((await enregistrer("Texte validé", 2)).status).toBe(200);
  expect(await etatAffiche()).toBe("validee");

  expect((await enregistrer("Texte repris", 2)).status).toBe(200);
  expect(await etatAffiche()).toBe("brouillon");
  // La validation est annulée : l'ancienne copie ne s'ouvre pas non plus.
  app.regler(APRES_OUVERTURE);
  const { html } = await lire();
  expect(html).not.toContain("Texte validé");
  expect(html).not.toContain("Texte repris");
});

test("après l'ouverture, corriger demande une confirmation et l'ami garde la copie précédente", async () => {
  await enregistrer("Texte validé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  app.regler(APRES_OUVERTURE);

  const refus = await enregistrer("Texte corrigé", 2);
  expect(refus.status).toBe(409);
  expect((await refus.json()).code).toBe("confirmation");
  expect(await texteRetrouve()).toBe("Texte validé");

  expect((await enregistrer("Texte corrigé", 2, { confirmer: true })).status).toBe(200);
  expect(await etatAffiche()).toBe("correction");
  let vue = (await lire()).html;
  expect(vue).toContain("Texte validé");
  expect(vue).not.toContain("Texte corrigé");

  // La correction est en cours : la suite ne redemande rien.
  expect((await enregistrer("Texte corrigé deux fois", 3)).status).toBe(200);
  expect((await genererEtValider(4)).status).toBe(200);
  vue = (await lire()).html;
  expect(vue).toContain("Texte corrigé deux fois");
  expect(vue).not.toContain("Texte validé");
});

test("avant l'ouverture, repasser en brouillon retire la validation sans toucher au texte ni à la voix", async () => {
  await enregistrer("Texte validé", 0);
  const validee = await (await genererEtValider(1)).json();
  // Un onglet qui n'a pas vu la dernière version ne retire rien.
  expect((await repasserEnBrouillon(1)).status).toBe(409);
  expect(await etatAffiche()).toBe("validee");

  const reponse = await repasserEnBrouillon(2);
  expect(reponse.status).toBe(200);
  expect(await reponse.json()).toMatchObject({
    etat: "brouillon",
    etatVoix: "a-jour",
    fichierVoix: validee.fichierVoix,
  });
  expect(await etatAffiche()).toBe("brouillon");
  expect(await texteRetrouve()).toBe("Texte validé");
  app.regler(APRES_OUVERTURE);
  expect((await lire()).html).not.toContain("Texte validé");
});

test("après l'ouverture, repasser en brouillon demande une confirmation et l'ami garde sa copie", async () => {
  await enregistrer("Texte validé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  app.regler(APRES_OUVERTURE);

  const refus = await repasserEnBrouillon(2);
  expect(refus.status).toBe(409);
  expect((await refus.json()).code).toBe("confirmation");
  expect(await etatAffiche()).toBe("validee");

  expect((await repasserEnBrouillon(2, { confirmer: true })).status).toBe(200);
  expect(await etatAffiche()).toBe("correction");
  expect((await lire()).html).toContain("Texte validé");

  // La correction est en cours : la suite ne redemande rien, et l'ami la reçoit une fois validée.
  expect((await enregistrer("Texte corrigé", 3)).status).toBe(200);
  expect((await lire()).html).toContain("Texte validé");
  expect((await genererEtValider(4)).status).toBe(200);
  expect((await lire()).html).toContain("Texte corrigé");
});

test("un lien faux affiche une page neutre, la même pour tous", async () => {
  app.regler(APRES_OUVERTURE);
  const faux = [`/l/${"A".repeat(43)}`, "/l/camille", "/l/1", `${ami.chemin}x`, "/ailleurs"];
  for (const chemin of faux) {
    const { statut, html } = await app.visiteur().page(chemin);
    expect(statut, chemin).toBe(404);
    expect(html, chemin).toContain("Il n’y a rien ici");
    expect(html, chemin).not.toContain("Camille");
  }
});

test("l'aperçu du lien dit seulement « Une lettre pour toi », sans indexation ni fuite d'adresse", async () => {
  await enregistrer("Un secret bien gardé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  for (const heure of ["2026-12-25T09:00:00Z", APRES_OUVERTURE]) {
    app.regler(heure);
    const { html, entetes } = await lire();
    expect(html).toContain("<title>Une lettre pour toi</title>");
    expect(html).toMatch(/<meta property="og:title" content="Une lettre pour toi"\/>/);
    expect(html).not.toMatch(/<meta[^>]*(description|og:image|Camille|secret)/);
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"\/>/);
    expect(entetes.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(entetes.get("referrer-policy")).toBe("no-referrer");
    expect(entetes.get("cache-control")).toContain("no-store");
    // Aucune ressource prise ailleurs : rien à qui transmettre l'adresse.
    expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);
  }
});

test("chaque ami ne lit que sa lettre", async () => {
  await enregistrer("Pour Camille", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  const camille = ami;
  ami = await ajouter("Noé");
  await enregistrer("Pour Noé", 0);
  expect((await genererEtValider(1)).status).toBe(200);
  app.regler(APRES_OUVERTURE);
  expect((await lire()).html).toContain("Pour Noé");
  expect((await lire()).html).not.toContain("Pour Camille");
  ami = camille;
  expect((await lire()).html).not.toContain("Pour Noé");
});
