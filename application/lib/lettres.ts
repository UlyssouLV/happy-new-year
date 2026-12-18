import { exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { config } from "./config";
import { maintenant } from "./horloge";

const estOuverte = () => maintenant() >= config().ouverture;

function exigerRevision(actuelle: number, vue: unknown) {
  if (vue !== actuelle) {
    throw new Refus(
      409,
      "conflit",
      "Cette lettre a été modifiée ailleurs. Copie ton texte, recharge la page, puis reprends tes changements.",
    );
  }
}

const resume = (id: number) => {
  const { revision, etat } = exigerAmi(id);
  return { revision, etat };
};

/** Enregistre le texte de travail. `revision` est celle que l'administrateur avait sous les yeux. */
export function enregistrerLettre(id: number, { texte, revision, confirmer }: Corps) {
  if (typeof texte !== "string") throw new Refus(400, "format", "Il manque le texte de la lettre.");
  return base()
    .transaction(() => {
      const ami = exigerAmi(id);
      if (texte === ami.texte) return resume(id);
      exigerRevision(ami.revision, revision);
      if (estOuverte()) {
        if (ami.etat === "validee" && confirmer !== true) {
          throw new Refus(
            409,
            "confirmation",
            "Cette lettre est déjà ouverte. Si tu la corriges, ton ami garde la version actuelle jusqu’à ta prochaine validation.",
          );
        }
      } else {
        base().prepare("DELETE FROM copies_validees WHERE ami_id = ?").run(id);
      }
      base().prepare("UPDATE lettres SET texte = ?, revision = revision + 1 WHERE ami_id = ?").run(texte, id);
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
      base()
        .prepare("INSERT OR REPLACE INTO copies_validees (ami_id, texte, revision, validee_le) VALUES (?, ?, ?, ?)")
        .run(id, ami.texte, ami.revision, maintenant().toISOString());
      return resume(id);
    })
    .immediate();
}

export type LettreRecue =
  | { etat: "inconnue" }
  | { etat: "attente"; ouverture: Date }
  | { etat: "en-preparation" }
  | { etat: "ouverte"; texte: string };

/** Tout ce que le lien personnel peut révéler, maintenant. Le texte n'est même pas lu avant l'heure. */
export function recevoirLettre(jeton: string): LettreRecue {
  const ami = base().prepare("SELECT id FROM amis WHERE jeton = ?").get(jeton) as { id: number } | undefined;
  if (!ami) return { etat: "inconnue" };
  if (!estOuverte()) return { etat: "attente", ouverture: config().ouverture };
  const copie = base().prepare("SELECT texte FROM copies_validees WHERE ami_id = ?").get(ami.id) as
    | { texte: string }
    | undefined;
  return copie ? { etat: "ouverte", texte: copie.texte } : { etat: "en-preparation" };
}
