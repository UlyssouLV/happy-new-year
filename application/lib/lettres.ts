import { type Etat, exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { config } from "./config";
import { maintenant } from "./horloge";
import type { Mot } from "./mots";

export const estOuverte = () => maintenant() >= config().ouverture;

export function exigerRevision(actuelle: number, vue: unknown) {
  if (vue !== actuelle) {
    throw new Refus(
      409,
      "conflit",
      "Cette lettre a été modifiée ailleurs. Copie ton texte, recharge la page, puis reprends tes changements.",
    );
  }
}

export const resume = (id: number) => {
  const { revision, etat, etatVoix, fichierVoix } = exigerAmi(id);
  return { revision, etat, etatVoix, fichierVoix };
};

/** Après l'ouverture, toucher à une lettre validée est un geste volontaire. */
export function exigerConfirmation(etat: Etat, confirmer: unknown) {
  if (estOuverte() && etat === "validee" && confirmer !== true) {
    throw new Refus(
      409,
      "confirmation",
      "Cette lettre est déjà ouverte. Si tu la corriges, ton ami garde la version actuelle jusqu’à ta prochaine validation.",
    );
  }
}

/** Le texte ou la voix a changé : avant l'ouverture, la validation tombe. Après, l'ami garde sa copie. */
export function noterModification(id: number) {
  if (!estOuverte()) base().prepare("DELETE FROM copies_validees WHERE ami_id = ?").run(id);
  base().prepare("UPDATE lettres SET revision = revision + 1 WHERE ami_id = ?").run(id);
}

/** Enregistre le texte de travail. `revision` est celle que l'administrateur avait sous les yeux. */
export function enregistrerLettre(id: number, { texte, revision, confirmer }: Corps) {
  if (typeof texte !== "string") throw new Refus(400, "format", "Il manque le texte de la lettre.");
  return base()
    .transaction(() => {
      const ami = exigerAmi(id);
      if (texte === ami.texte) return resume(id);
      exigerRevision(ami.revision, revision);
      exigerConfirmation(ami.etat, confirmer);
      base().prepare("UPDATE lettres SET texte = ? WHERE ami_id = ?").run(texte, id);
      noterModification(id);
      return resume(id);
    })
    .immediate();
}

/** Fige la copie que l'ami pourra lire. */
export function validerLettre(id: number, { revision }: Corps) {
  return base()
    .transaction(() => {
      const ami = exigerAmi(id);
      exigerRevision(ami.revision, revision);
      if (!ami.texte.trim()) throw new Refus(422, "vide", "La lettre est vide : écris-la avant de la valider.");
      if (ami.etatVoix === "absente") {
        throw new Refus(422, "voix", "La lettre n’a pas encore de voix : génère-la et écoute-la avant de valider.");
      }
      if (ami.etatVoix === "perimee") {
        throw new Refus(422, "voix", "La voix est périmée : le texte a changé depuis. Régénère-la avant de valider.");
      }
      base()
        .prepare(
          `INSERT OR REPLACE INTO copies_validees (ami_id, texte, fichier_voix, mots, revision, validee_le)
           SELECT ami_id, texte, fichier, mots, ?, ? FROM voix WHERE ami_id = ?`,
        )
        .run(ami.revision, maintenant().toISOString(), id);
      return resume(id);
    })
    .immediate();
}

/** Ce qu'il faut pour écouter une lettre : son texte, le son, et l'heure de chaque mot. */
export type LettreLue = { texte: string; fichierVoix: string; mots: Mot[] };

const presenterLue = (ligne: unknown): LettreLue | undefined => {
  const lue = ligne as (Omit<LettreLue, "mots"> & { mots: string }) | undefined;
  return lue && { ...lue, mots: JSON.parse(lue.mots) };
};

/** La lettre de travail, telle que l'ami la recevrait si elle était validée. Rien si sa voix manque ou est périmée. */
export function apercevoirLettre(id: number): LettreLue | undefined {
  return presenterLue(
    base()
      .prepare(
        `SELECT voix.texte, voix.fichier AS fichierVoix, voix.mots
         FROM voix JOIN lettres USING (ami_id) WHERE ami_id = ? AND voix.texte = lettres.texte`,
      )
      .get(id),
  );
}

export type LettreRecue =
  | { etat: "inconnue" }
  | { etat: "attente"; ouverture: Date }
  | { etat: "en-preparation" }
  | ({ etat: "ouverte" } & LettreLue);

/** Tout ce que le lien personnel peut révéler, maintenant. Ni le texte ni la voix ne sont lus avant l'heure. */
export function recevoirLettre(jeton: string): LettreRecue {
  const ami = base().prepare("SELECT id FROM amis WHERE jeton = ?").get(jeton) as { id: number } | undefined;
  if (!ami) return { etat: "inconnue" };
  if (!estOuverte()) return { etat: "attente", ouverture: config().ouverture };
  const copie = presenterLue(
    base().prepare("SELECT texte, fichier_voix AS fichierVoix, mots FROM copies_validees WHERE ami_id = ?").get(ami.id),
  );
  return copie ? { etat: "ouverte", ...copie } : { etat: "en-preparation" };
}
