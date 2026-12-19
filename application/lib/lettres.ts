import { type Etat, exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { config } from "./config";
import { maintenant } from "./horloge";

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

export type LettreRecue =
  | { etat: "inconnue" }
  | { etat: "attente"; ouverture: Date }
  | { etat: "en-preparation" }
  | { etat: "ouverte"; texte: string; fichierVoix: string };

/** Tout ce que le lien personnel peut révéler, maintenant. Ni le texte ni la voix ne sont lus avant l'heure. */
export function recevoirLettre(jeton: string): LettreRecue {
  const ami = base().prepare("SELECT id FROM amis WHERE jeton = ?").get(jeton) as { id: number } | undefined;
  if (!ami) return { etat: "inconnue" };
  if (!estOuverte()) return { etat: "attente", ouverture: config().ouverture };
  const copie = base().prepare("SELECT texte, fichier_voix AS fichierVoix FROM copies_validees WHERE ami_id = ?").get(ami.id) as
    | { texte: string; fichierVoix: string }
    | undefined;
  return copie ? { etat: "ouverte", ...copie } : { etat: "en-preparation" };
}
