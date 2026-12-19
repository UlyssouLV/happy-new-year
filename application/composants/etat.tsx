import type { Ami, Etat, EtatVoix as Voix } from "@/lib/amis";
import type { EtatEnvoi as Envoi } from "@/lib/file-envois";

const LIBELLES: Record<Etat, string> = {
  brouillon: "Brouillon, à valider",
  validee: "Validée",
  correction: "Correction en cours, à valider",
};

export function EtatLettre({ etat }: { etat: Etat }) {
  return (
    <span className="etat" data-etat={etat}>
      {LIBELLES[etat]}
    </span>
  );
}

const LIBELLES_VOIX: Record<Voix, string> = {
  absente: "À générer",
  "a-jour": "À jour",
  perimee: "Périmée : le texte a changé",
};

export function EtatVoix({ etat }: { etat: Voix }) {
  return (
    <span className="etat" data-voix={etat}>
      {LIBELLES_VOIX[etat]}
    </span>
  );
}

const LIBELLES_ENVOI: Record<Envoi, string> = {
  prevu: "Prévu",
  retenu: "Retenu : lettre à valider",
  "en-cours": "Envoi en cours",
  envoye: "Envoyé",
  incertain: "Incertain : vérifie dans WhatsApp",
  echec: "Échec",
};

export function EtatEnvoi({ ami: { etat, etatEnvoi, raisonEnvoi } }: { ami: Pick<Ami, "etat" | "etatEnvoi" | "raisonEnvoi"> }) {
  return (
    <span className="etat" data-envoi={etatEnvoi}>
      {etatEnvoi === "retenu" && etat === "validee" ? "Retenu : choisis une nouvelle heure" : LIBELLES_ENVOI[etatEnvoi]}
      {raisonEnvoi && ` : ${raisonEnvoi}`}
    </span>
  );
}
