import { exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { config } from "./config";
import { EchecVoix, prononcer } from "./elevenlabs";
import { ecrireFichier, effacerFichiersInutiles } from "./fichiers";
import { exigerConfirmation, exigerRevision, noterModification, resume } from "./lettres";
import { heuresDesMots, type Mot } from "./mots";

/** Les lettres dont la voix se prépare : un second geste serait payé deux fois. */
const enCours = new Set<number>();

/** Génère la voix de toute la lettre. Rien ne change tant que la nouvelle voix n'est pas complète. */
export async function genererVoix(id: number, { revision, confirmer }: Corps) {
  const ami = exigerAmi(id);
  exigerRevision(ami.revision, revision);
  if (!ami.texte.trim()) throw new Refus(422, "vide", "La lettre est vide : écris-la avant de générer sa voix.");
  exigerConfirmation(ami.etat, confirmer);
  if (enCours.has(id)) {
    throw new Refus(409, "en-cours", "La voix de cette lettre est déjà en cours de génération. Recharge la page dans une minute.");
  }

  enCours.add(id);
  try {
    const { audio, prononces } = await prononcer(ami.texte, config().elevenlabs);
    const mots = heuresDesMots(ami.texte, prononces);
    if (!mots) throw new EchecVoix("Les heures reçues d’ElevenLabs ne correspondent pas au texte de la lettre. Réessaie.");
    base()
      .transaction(() => {
        // La lettre a pu changer, ou l'ami être retiré, pendant la génération.
        exigerRevision(exigerAmi(id).revision, revision);
        base()
          .prepare("INSERT OR REPLACE INTO voix (ami_id, texte, fichier, mots) VALUES (?, ?, ?, ?)")
          .run(id, ami.texte, ecrireFichier("voix", audio), JSON.stringify(mots));
        noterModification(id);
      })
      .immediate();
    effacerFichiersInutiles();
  } catch (erreur) {
    if (erreur instanceof EchecVoix) throw new Refus(502, "voix", erreur.message);
    throw erreur;
  } finally {
    enCours.delete(id);
  }
  return { ...resume(id), voix: { mots: lireMots(id) } };
}

function lireMots(id: number): Mot[] {
  return JSON.parse(base().prepare("SELECT mots FROM voix WHERE ami_id = ?").pluck().get(id) as string);
}
