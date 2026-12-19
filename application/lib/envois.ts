import { type Ami, exigerAmi } from "./amis";
import { type Corps, Refus } from "./api";
import { base } from "./base";
import { messageType } from "./file-envois";
import { depuisParis, heureSaisissable, maintenant } from "./horloge";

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
      if (["en-cours", "envoye", "incertain"].includes(ami.etatEnvoi)) {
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
