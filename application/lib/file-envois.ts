// La file des envois, partagée par l'application et le processus d'envoi. Node la lit sans construction :
// ses imports portent leur extension, et rien ici ne dépend de Next.
import { base } from "./base.ts";
import { config } from "./config.ts";
import { maintenant } from "./horloge.ts";

/**
 * - `prevu` : partira à son heure.
 * - `retenu` : la lettre n'était pas validée à son heure. Attend une nouvelle heure.
 * - `en-cours` : confié à WhatsApp, qui n'a pas encore répondu.
 * - `envoye` : reçu par WhatsApp.
 * - `incertain` : parti ou non, personne ne le sait. Jamais relancé seul.
 * - `echec` : sûrement pas parti, `raison` dit pourquoi. Attend une nouvelle heure.
 */
export type EtatEnvoi = "prevu" | "retenu" | "en-cours" | "envoye" | "incertain" | "echec";

const MINUTE = 60 * 1000;
const ESPACEMENT = 20 * MINUTE;
/** Au-delà, un envoi est en retard : il suit le précédent de 20 minutes au lieu de partir aussitôt. */
const TOLERANCE = 2 * MINUTE;

export const lienPersonnel = (jeton: string) => `${config().urlPublique}/l/${jeton}`;

export const messageType = (prenom: string, lien: string) =>
  `Salut ${prenom}, je t’ai écrit une lettre. Elle t’attend ici, à écouter avec le son :\n${lien}`;

/** L'heure d'un nouvel ami : l'ouverture, puis 20 minutes après le dernier envoi, sans jamais proposer le passé. */
export function heureProposee(): string {
  const dernier = base()
    .prepare("SELECT max(max(prevu_le, coalesce(parti_le, ''))) FROM envois")
    .pluck()
    .get() as string | null;
  const voulue = dernier ? Date.parse(dernier) + ESPACEMENT : config().ouverture.getTime();
  const heure = maintenant().getTime();
  const proposee = voulue > heure ? voulue : heure + ESPACEMENT;
  return new Date(Math.ceil(proposee / MINUTE) * MINUTE).toISOString();
}

const VALIDEE = `EXISTS (
  SELECT 1 FROM copies_validees JOIN lettres USING (ami_id)
  WHERE ami_id = envois.ami_id AND copies_validees.revision = lettres.revision)`;

/** Met de côté ceux dont l'heure est venue sans lettre validée : les suivants n'attendent pas. */
export function retenirNonValides() {
  base()
    .prepare(`UPDATE envois SET etat = 'retenu' WHERE etat = 'prevu' AND prevu_le <= ? AND NOT ${VALIDEE}`)
    .run(maintenant().toISOString());
}

export type Depart = { amiId: number; numero: string; texte: string };

/**
 * Prend le prochain envoi à faire, s'il y en a un, et le marque « en cours » avant tout appel à WhatsApp :
 * quoi qu'il arrive ensuite, il ne sera plus jamais repris.
 */
export function prendreEnvoi(idWhatsApp: string): Depart | undefined {
  return base()
    .transaction(() => {
      const heure = maintenant();
      const prochain = base()
        .prepare(
          `SELECT ami_id AS amiId, numero, prenom, jeton, message, prevu_le AS prevuLe
           FROM envois JOIN amis ON amis.id = ami_id
           WHERE etat = 'prevu' AND prevu_le <= ? AND ${VALIDEE} ORDER BY prevu_le, ami_id LIMIT 1`,
        )
        .get(heure.toISOString()) as
        | { amiId: number; numero: string; prenom: string; jeton: string; message: string | null; prevuLe: string }
        | undefined;
      if (!prochain || tropTot(prochain.prevuLe, heure)) return undefined;
      const { amiId, numero, prenom, jeton, message } = prochain;
      const texte = message ?? messageType(prenom, lienPersonnel(jeton));
      base()
        .prepare("UPDATE envois SET etat = 'en-cours', parti_le = ?, message = ?, id_whatsapp = ? WHERE ami_id = ?")
        .run(heure.toISOString(), texte, idWhatsApp, amiId);
      return { amiId, numero, texte };
    })
    .immediate();
}

/** Autour d'un retard, les envois s'espacent. À l'heure, ils suivent les heures choisies par l'administrateur. */
function tropTot(prevuLe: string, heure: Date): boolean {
  const dernier = base()
    .prepare(
      `SELECT parti_le AS partiLe, prevu_le AS prevuLe FROM envois
       WHERE etat IN ('en-cours', 'envoye', 'incertain') ORDER BY parti_le DESC LIMIT 1`,
    )
    .get() as { partiLe: string; prevuLe: string } | undefined;
  if (!dernier) return false;
  const enRetard = (prevu: string, instant: number) => instant - Date.parse(prevu) > TOLERANCE;
  const parti = Date.parse(dernier.partiLe);
  const espacer = enRetard(prevuLe, heure.getTime()) || enRetard(dernier.prevuLe, parti);
  return espacer && heure.getTime() < parti + ESPACEMENT;
}

export function noterSort(amiId: number, etat: "envoye" | "incertain" | "echec", raison?: string) {
  base().prepare("UPDATE envois SET etat = ?, raison = ? WHERE ami_id = ?").run(etat, raison ?? null, amiId);
}

/** Au démarrage : ce que l'arrêt précédent a interrompu est peut-être parti. */
export function marquerInterrompus() {
  base().prepare("UPDATE envois SET etat = 'incertain' WHERE etat = 'en-cours'").run();
}

/** Le texte déjà parti sous cet identifiant : WhatsApp le redemande quand un téléphone n'a pas su le lire. */
export const texteParti = (idWhatsApp: string) =>
  base().prepare("SELECT message FROM envois WHERE id_whatsapp = ?").pluck().get(idWhatsApp) as string | undefined;
