import path from "node:path";
import { MODELE_PAR_DEFAUT } from "./elevenlabs.ts";

const LONGUEUR_MOT_DE_PASSE = 12;

/** Lit et vérifie la configuration. Une valeur douteuse arrête tout plutôt que d'ouvrir une lettre trop tôt. */
export function config() {
  const motDePasse = process.env.ADMIN_MOT_DE_PASSE ?? "";
  if (motDePasse.length < LONGUEUR_MOT_DE_PASSE) {
    throw new Error(`Configuration : ADMIN_MOT_DE_PASSE doit avoir au moins ${LONGUEUR_MOT_DE_PASSE} caractères.`);
  }

  const texteOuverture = process.env.OUVERTURE || "2026-12-25T11:00:00+01:00";
  const ouverture = new Date(texteOuverture);
  if (!/T.*(Z|[+-]\d{2}:\d{2})$/.test(texteOuverture) || Number.isNaN(ouverture.getTime())) {
    throw new Error("Configuration : OUVERTURE doit être une date avec son fuseau, comme 2026-12-25T11:00:00+01:00.");
  }

  const urlPublique = process.env.URL_PUBLIQUE || "http://localhost:3000";
  if (!URL.canParse(urlPublique)) throw new Error("Configuration : URL_PUBLIQUE n'est pas une adresse valide.");

  return {
    motDePasse,
    ouverture,
    urlPublique: new URL(urlPublique).origin,
    dossierDonnees: process.env.DOSSIER_DONNEES || path.join(process.cwd(), "data"),
    // Vides, l'application marche : seule la génération de la voix les réclame.
    elevenlabs: {
      cle: process.env.ELEVENLABS_CLE ?? "",
      voix: process.env.ELEVENLABS_VOIX ?? "",
      modele: process.env.ELEVENLABS_MODELE || MODELE_PAR_DEFAUT,
    },
  };
}
