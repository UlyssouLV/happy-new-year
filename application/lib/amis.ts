import { randomBytes } from "node:crypto";
import parsePhoneNumber from "libphonenumber-js";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { effacerFichiersInutiles } from "./fichiers";
import { type EtatEnvoi, heureProposee, lienPersonnel, messageType } from "./file-envois";

/** Où en est la lettre : jamais validée, validée, ou validée puis reprise après l'ouverture. */
export type Etat = "brouillon" | "validee" | "correction";

/** La voix lit-elle le texte actuel ? */
export type EtatVoix = "absente" | "a-jour" | "perimee";

type Ligne = {
  id: number;
  prenom: string;
  numero: string;
  jeton: string;
  texte: string;
  revision: number;
  etat: Etat;
  etatVoix: EtatVoix;
  fichierVoix: string | null;
  prevuLe: string;
  etatEnvoi: EtatEnvoi;
  message: string | null;
  raisonEnvoi: string | null;
  distribueLe: string | null;
  luLe: string | null;
  ouverteLe: string | null;
};

const SELECTION = `
  SELECT amis.*, lettres.texte, lettres.revision,
    CASE
      WHEN copies_validees.revision IS NULL THEN 'brouillon'
      WHEN copies_validees.revision = lettres.revision THEN 'validee'
      ELSE 'correction'
    END AS etat,
    CASE
      WHEN voix.texte IS NULL THEN 'absente'
      WHEN voix.texte = lettres.texte THEN 'a-jour'
      ELSE 'perimee'
    END AS etatVoix,
    voix.fichier AS fichierVoix,
    envois.prevu_le AS prevuLe, envois.etat AS etatEnvoi, envois.message, envois.raison AS raisonEnvoi,
    envois.distribue_le AS distribueLe, envois.lu_le AS luLe, envois.ouverte_le AS ouverteLe
  FROM amis
  JOIN envois ON envois.ami_id = amis.id
  JOIN lettres ON lettres.ami_id = amis.id
  LEFT JOIN voix ON voix.ami_id = amis.id
  LEFT JOIN copies_validees ON copies_validees.ami_id = amis.id`;

const presenter = ({ jeton, ...ami }: Ligne) => ({
  ...ami,
  numeroAffiche: parsePhoneNumber(ami.numero)?.formatInternational() ?? ami.numero,
  lien: lienPersonnel(jeton),
  message: ami.message ?? messageType(ami.prenom, lienPersonnel(jeton)),
});

export type Ami = ReturnType<typeof presenter>;

/** Tous les amis, dans l'ordre des envois. */
export function listerAmis(): Ami[] {
  return (base().prepare(`${SELECTION} ORDER BY envois.prevu_le, amis.id`).all() as Ligne[]).map(presenter);
}

export function trouverAmi(id: number): Ami | undefined {
  const ligne = base().prepare(`${SELECTION} WHERE amis.id = ?`).get(id) as Ligne | undefined;
  return ligne && presenter(ligne);
}

export function exigerAmi(id: number): Ami {
  const ami = trouverAmi(id);
  if (!ami) throw new Refus(404, "inconnu", "Cet ami n’est plus dans la liste.");
  return ami;
}

function verifierFiche(corps: Corps) {
  const prenom = String(corps.prenom ?? "").trim();
  if (!prenom) throw new Refus(422, "prenom", "Il manque le prénom.");
  const numero = parsePhoneNumber(String(corps.numero ?? "").trim(), { defaultCountry: "FR", extract: false });
  if (!numero?.isValid() || numero.ext) {
    throw new Refus(
      422,
      "numero",
      "Ce numéro de téléphone n’est pas valide. Écris-le comme 06 12 34 56 78, ou avec l’indicatif du pays : +32 …",
    );
  }
  return { prenom, numero: numero.number as string };
}

export function ajouterAmi(corps: Corps): Ami {
  const { prenom, numero } = verifierFiche(corps);
  const jeton = randomBytes(32).toString("base64url");
  const ajouter = base().transaction(() => {
    const { lastInsertRowid } = base()
      .prepare("INSERT INTO amis (prenom, numero, jeton) VALUES (?, ?, ?)")
      .run(prenom, numero, jeton);
    base().prepare("INSERT INTO lettres (ami_id) VALUES (?)").run(lastInsertRowid);
    base().prepare("INSERT INTO envois (ami_id, prevu_le) VALUES (?, ?)").run(lastInsertRowid, heureProposee());
    return Number(lastInsertRowid);
  });
  return exigerAmi(ajouter.immediate());
}

export function modifierAmi(id: number, corps: Corps): Ami {
  exigerAmi(id);
  const { prenom, numero } = verifierFiche(corps);
  base().prepare("UPDATE amis SET prenom = ?, numero = ? WHERE id = ?").run(prenom, numero, id);
  return exigerAmi(id);
}

/** Retire l'ami, sa lettre, sa voix, ses images, ses pauses, ses vidéos et sa copie validée. Son lien ne mène plus nulle part. */
export function retirerAmi(id: number) {
  exigerAmi(id);
  base().prepare("DELETE FROM amis WHERE id = ?").run(id);
  effacerFichiersInutiles();
}
