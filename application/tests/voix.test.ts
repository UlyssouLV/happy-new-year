import { afterEach, beforeEach, expect, test } from "vitest";
import { APRES_OUVERTURE, Application, OUVERTURE, type Visiteur } from "./application";
import { voixInventee } from "./elevenlabs";

let app: Application;
let admin: Visiteur;
let ami: { id: number; chemin: string };
beforeEach(async () => {
  app = await Application.demarrer();
  admin = await app.administrateur();
  const ajout = await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" });
  const { id, lien } = await ajout.json();
  ami = { id, chemin: new URL(lien).pathname };
});
afterEach(() => app.nettoyer());

const enregistrer = (texte: string, revision: number, options = {}) =>
  admin.envoyer("PUT", `/api/admin/amis/${ami.id}/lettre`, { texte, revision, ...options });
const generer = (revision: number, options = {}) =>
  admin.envoyer("POST", `/api/admin/amis/${ami.id}/voix`, { revision, ...options });
const valider = (revision: number) => admin.envoyer("POST", `/api/admin/amis/${ami.id}/lettre/validation`, { revision });

/** Ce que l'administrateur entend ; ce que l'ami entend. */
const ecouter = async () => (await admin.requete(`/api/admin/amis/${ami.id}/voix`)).text();
const entendre = (options?: RequestInit) => app.visiteur().requete(`${ami.chemin}/voix`, options);

async function etats() {
  const { html } = await admin.page(`/admin/amis/${ami.id}`);
  return { lettre: /data-etat="([^"]*)"/.exec(html)?.[1], voix: /data-voix="([^"]*)"/.exec(html)?.[1] };
}

test("un geste génère la voix de toute la lettre, que l'administrateur écoute et régénère", async () => {
  await enregistrer("Chère Camille,\n\nJoyeux Noël.", 0);
  expect((await etats()).voix).toBe("absente");

  expect((await generer(1)).status).toBe(200);
  expect((await etats()).voix).toBe("a-jour");
  expect(await ecouter()).toBe("son de : Chère Camille,\n\nJoyeux Noël.");
  expect(app.elevenlabs.demandes).toEqual([
    {
      chemin: "/v1/text-to-speech/voix-de-test/with-timestamps?output_format=mp3_44100_128",
      cle: "cle-de-test",
      corps: { text: "Chère Camille,\n\nJoyeux Noël.", model_id: "modele-de-test", language_code: "fr" },
    },
  ]);

  app.elevenlabs.repondre = (texte) => ({ corps: voixInventee(texte, "seconde prise") });
  expect((await generer(2)).status).toBe(200);
  expect(await ecouter()).toBe("seconde prise");

  await app.redemarrer();
  expect(await ecouter()).toBe("seconde prise");
});

test("l'heure de chaque mot est enregistrée, accents, apostrophes, ponctuation, nombres et emojis compris", async () => {
  await enregistrer("L’été 2026 : c'est\n\n🎄 «\u00a0où\u00a0» ?", 0);
  const { voix } = await (await generer(1)).json();
  expect(voix.mots).toEqual([
    { texte: "L’été", position: 0, debut: 0, fin: 0.5 },
    { texte: "2026", position: 6, debut: 0.6, fin: 1 },
    { texte: ":", position: 11, debut: 1.1, fin: 1.2 },
    { texte: "c'est", position: 13, debut: 1.3, fin: 1.8 },
    { texte: "🎄", position: 20, debut: 2, fin: 2.1 },
    { texte: "«", position: 23, debut: 2.2, fin: 2.3 },
    { texte: "où", position: 25, debut: 2.4, fin: 2.6 },
    { texte: "»", position: 28, debut: 2.7, fin: 2.8 },
    { texte: "?", position: 30, debut: 2.9, fin: 3 },
  ]);
});

test("les mots restent à l'heure quand ElevenLabs omet les emojis et resserre les espaces", async () => {
  await enregistrer("Oui 🎄👩‍👩‍👧 !\n\nÀ toi 💛", 0);
  app.elevenlabs.repondre = (texte) => ({ corps: voixInventee(texte, "son", [..."Oui ! À toi"]) });
  const { voix } = await (await generer(1)).json();
  expect(voix.mots).toEqual([
    { texte: "Oui", position: 0, debut: 0, fin: 0.3 },
    { texte: "🎄👩‍👩‍👧", position: 4, debut: 0.3, fin: 0.3 }, // muet : il apparaît avec la fin du mot précédent
    { texte: "!", position: 15, debut: 0.4, fin: 0.5 },
    { texte: "À", position: 18, debut: 0.6, fin: 0.7 },
    { texte: "toi", position: 20, debut: 0.8, fin: 1.1 },
    { texte: "💛", position: 24, debut: 1.1, fin: 1.1 },
  ]);
});

test("modifier le texte périme la voix, et la validation est refusée avec la raison", async () => {
  await enregistrer("Premier texte", 0);
  const sansVoix = await valider(1);
  expect(sansVoix.status).toBe(422);
  expect((await sansVoix.json()).message).toContain("n’a pas encore de voix");

  await generer(1);
  await enregistrer("Second texte", 2);
  expect(await etats()).toEqual({ lettre: "brouillon", voix: "perimee" });
  const perimee = await valider(3);
  expect(perimee.status).toBe(422);
  expect((await perimee.json()).message).toContain("périmée");

  await generer(3);
  expect((await valider(4)).status).toBe(200);
  expect(await etats()).toEqual({ lettre: "validee", voix: "a-jour" });
});

test("un échec dit sa cause et conserve la voix précédente et la validation", async () => {
  await enregistrer("Chère Camille", 0);
  await generer(1);
  await valider(2);

  const erreur = (code: string, message = "") => ({ detail: { type: "x", code, message } });
  const echecs: [number, unknown, string][] = [
    [401, erreur("invalid_api_key"), "ELEVENLABS_CLE"],
    [402, erreur("insufficient_credits"), "crédits"],
    [401, { detail: { status: "quota_exceeded", message: "" } }, "crédits"],
    [404, erreur("voice_not_found"), "ELEVENLABS_VOIX"],
    [400, erreur("text_too_long"), "trop longue"],
    [400, erreur("unsupported_model"), "ELEVENLABS_MODELE"],
    [429, erreur("rate_limit_exceeded"), "Réessaie"],
    [503, "en panne", "Réessaie"],
    [422, { detail: [{ msg: "champ inattendu" }] }, "champ inattendu"],
    [200, { audio_base64: "", alignment: null }, "incomplète"],
    [200, voixInventee("Un tout autre texte"), "ne correspondent pas"],
  ];
  for (const [statut, corps, cause] of echecs) {
    app.elevenlabs.repondre = () => ({ statut, corps });
    const reponse = await generer(2);
    expect(reponse.status, cause).toBe(502);
    expect((await reponse.json()).message, cause).toContain(cause);
  }
  app.elevenlabs.arreter();
  const coupure = await generer(2);
  expect(coupure.status).toBe(502);
  expect((await coupure.json()).message).toContain("ne répond pas");

  expect(await ecouter()).toBe("son de : Chère Camille");
  expect(await etats()).toEqual({ lettre: "validee", voix: "a-jour" });
});

test("sans clé, l'application marche et la génération dit quoi renseigner", async () => {
  const autre = await Application.demarrer(undefined, { ELEVENLABS_CLE: "" });
  try {
    const admin = await autre.administrateur();
    const { id } = await (
      await admin.envoyer("POST", "/api/admin/amis", { prenom: "Camille", numero: "0639980001" })
    ).json();
    await admin.envoyer("PUT", `/api/admin/amis/${id}/lettre`, { texte: "Bonjour", revision: 0 });
    const refus = await admin.envoyer("POST", `/api/admin/amis/${id}/voix`, { revision: 1 });
    expect(refus.status).toBe(502);
    expect((await refus.json()).message).toContain("ELEVENLABS_CLE");
  } finally {
    await autre.nettoyer();
  }
});

test("une lettre vide, ou modifiée ailleurs, n'est pas envoyée à ElevenLabs", async () => {
  expect((await generer(0)).status).toBe(422);
  await enregistrer("Chère Camille", 0);
  expect((await generer(0)).status).toBe(409);
  expect(app.elevenlabs.demandes).toEqual([]);
});

test("pendant une génération, une seconde est refusée et un texte modifié ailleurs n'est pas écrasé", async () => {
  await enregistrer("Premier texte", 0);
  let finir = () => {};
  const recue = new Promise<void>((arrivee) => {
    app.elevenlabs.repondre = async (texte) => {
      arrivee();
      await new Promise<void>((fin) => (finir = fin));
      return { corps: voixInventee(texte) };
    };
  });
  const premiere = generer(1);
  await recue;
  const seconde = await generer(1);
  expect(seconde.status).toBe(409);
  expect((await seconde.json()).message).toContain("déjà");

  await enregistrer("Second texte", 1);
  finir();
  expect((await premiere).status).toBe(409);
  expect((await etats()).voix).toBe("absente");
  expect(app.elevenlabs.demandes).toHaveLength(1);
});

test("avant l'ouverture, la voix n'est pas accessible par le lien de l'ami", async () => {
  await enregistrer("Un secret", 0);
  await generer(1);
  await valider(2);
  app.regler("2026-12-25T09:59:59Z");
  const avant = await entendre();
  expect(avant.status).toBe(404);
  expect(await avant.text()).not.toContain("secret");
  expect((await app.visiteur().requete(`/api/admin/amis/${ami.id}/voix`)).status).toBe(401);

  app.regler(OUVERTURE);
  const apres = await entendre();
  expect(apres.status).toBe(200);
  expect(apres.headers.get("content-type")).toBe("audio/mpeg");
  expect(await apres.text()).toBe("son de : Un secret");
  expect((await app.visiteur().requete(`/l/${"A".repeat(43)}/voix`)).status).toBe(404);
});

test("après l'ouverture, une voix jamais validée reste inaccessible", async () => {
  await enregistrer("Un brouillon", 0);
  await generer(1);
  app.regler(APRES_OUVERTURE);
  expect((await entendre()).status).toBe(404);
});

test("avant l'ouverture, régénérer la voix repasse la lettre en brouillon", async () => {
  await enregistrer("Chère Camille", 0);
  await generer(1);
  await valider(2);
  await generer(2);
  expect((await etats()).lettre).toBe("brouillon");
});

test("après l'ouverture, régénérer demande confirmation et l'ami garde la voix validée", async () => {
  await enregistrer("Chère Camille", 0);
  await generer(1);
  await valider(2);
  app.regler(APRES_OUVERTURE);
  app.elevenlabs.repondre = (texte) => ({ corps: voixInventee(texte, "nouvelle prise") });

  const refus = await generer(2);
  expect(refus.status).toBe(409);
  expect((await refus.json()).code).toBe("confirmation");
  expect(app.elevenlabs.demandes).toHaveLength(1);

  expect((await generer(2, { confirmer: true })).status).toBe(200);
  expect((await etats()).lettre).toBe("correction");
  expect(await ecouter()).toBe("nouvelle prise");
  expect(await (await entendre()).text()).toBe("son de : Chère Camille");

  await valider(3);
  expect(await (await entendre()).text()).toBe("nouvelle prise");
});

test("la voix se lit par morceaux, comme le demande Safari", async () => {
  await enregistrer("Bonjour", 0); // « son de : Bonjour » : 16 octets
  await generer(1);
  await valider(2);
  app.regler(OUVERTURE);
  const morceaux = [
    ["bytes=0-1", "so", "bytes 0-1/16"],
    ["bytes=9-", "Bonjour", "bytes 9-15/16"],
    ["bytes=-4", "jour", "bytes 12-15/16"],
    ["bytes=9-999", "Bonjour", "bytes 9-15/16"],
  ];
  for (const [range, contenu, annonce] of morceaux) {
    const reponse = await entendre({ headers: { range } });
    expect(reponse.status, range).toBe(206);
    expect(reponse.headers.get("content-range"), range).toBe(annonce);
    expect(await reponse.text(), range).toBe(contenu);
  }
  expect((await entendre({ headers: { range: "bytes=16-" } })).status).toBe(416);
});

test("une page ouverte avant une correction ne reçoit jamais une voix qui n'est plus celle de son texte", async () => {
  await enregistrer("Chère Camille", 0);
  const { fichierVoix: ancienne } = await (await generer(1)).json();
  await valider(2);
  app.regler(APRES_OUVERTURE);
  const demander = (fichier: string) => app.visiteur().requete(`${ami.chemin}/voix?fichier=${fichier}`);
  expect((await demander(ancienne)).status).toBe(200);

  const { fichierVoix: nouvelle } = await (await generer(2, { confirmer: true })).json();
  expect((await demander(nouvelle)).status).toBe(404); // pas encore validée
  await valider(3);
  expect((await demander(ancienne)).status).toBe(404);
  expect((await demander(nouvelle)).status).toBe(200);
});
