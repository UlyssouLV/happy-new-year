import { type Ami, exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { messageType } from "./file-envois";
import { depuisParis, heureSaisissable, maintenant } from "./horloge";
import { processusMuet } from "./whatsapp";

function verifierHeure(saisie: unknown): string {
  const heure = depuisParis(String(saisie));
  if (!heure) throw new Refus(422, "heure", "Cette heure d’envoi est illisible.");
  if (heure <= maintenant()) throw new Refus(422, "heure", "Cette heure est déjà passée : choisis-en une à venir.");
  return heure.toISOString();
}

/** Vide ou inchangé, le message reste le message type : il suit alors le prénom de l'ami. */
function verifierMessage(saisie: unknown, ami: Ami): string | null {
  const message = String(saisie).replaceAll("\r\n", "\n").trim();
  if (!message || message === messageType(ami.prenom, ami.lien)) return null;
  if (!message.includes(ami.lien)) {
    throw new Refus(422, "lien", `Le message doit contenir le lien personnel de ${ami.prenom} : ${ami.lien}`);
  }
  return message;
}

/** Change l'heure, à Paris, ou le message d'un envoi qui n'est pas parti. Une nouvelle heure remet l'ami dans la file. */
export function modifierEnvoi(id: number, { heure, message }: Corps): Ami {
  return base()
    .transaction(() => {
      const ami = exigerAmi(id);
      if (["en-cours", "envoye", "incertain", "manuel"].includes(ami.etatEnvoi)) {
        throw new Refus(409, "parti", "Ce message est déjà parti, ou l’est peut-être : il ne se modifie plus.");
      }
      if (message !== undefined) {
        base().prepare("UPDATE envois SET message = ? WHERE ami_id = ?").run(verifierMessage(message, ami), id);
      }
      if (heure !== undefined && heure !== heureSaisissable(new Date(ami.prevuLe))) {
        base()
          .prepare("UPDATE envois SET prevu_le = ?, etat = 'prevu', raison = NULL, parti_le = NULL WHERE ami_id = ?")
          .run(verifierHeure(heure), id);
      }
      return exigerAmi(id);
    })
    .immediate();
}

/**
 * « Envoyer moi-même » : sort l'ami de la file, puis donne l'adresse qui ouvre WhatsApp sur son numéro, message prêt.
 * Dans cet ordre, le message automatique ne peut plus doubler celui de l'administrateur.
 */
export function envoyerSoiMeme(id: number): { adresse: string } {
  return base()
    .transaction(() => {
      const { etat, etatEnvoi, numero, message } = exigerAmi(id);
      if (etatEnvoi === "envoye") throw new Refus(409, "parti", "WhatsApp a déjà reçu ce message.");
      // Si le processus d'envoi est mort en route, personne d'autre ne dira ce qu'est devenu le message.
      if (etatEnvoi === "en-cours" && !processusMuet()) {
        throw new Refus(409, "en-cours", "Ce message est en train de partir : attends une minute, puis recharge la page.");
      }
      if (etat !== "validee") throw new Refus(409, "validation", "Valide d’abord la lettre : son lien ne doit pas partir avant.");
      base()
        .prepare(
          `UPDATE envois SET etat = 'manuel', message = ?, raison = NULL,
             parti_le = CASE WHEN etat IN ('prevu', 'retenu', 'echec') THEN NULL ELSE parti_le END
           WHERE ami_id = ?`,
        )
        .run(message, id);
      return { adresse: `https://wa.me/${numero.slice(1)}?text=${encodeURIComponent(message)}` };
    })
    .immediate();
}
