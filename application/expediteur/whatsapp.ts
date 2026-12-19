/** Ce que WhatsApp annonce à tout moment. `qr` est le code à scanner, quand il y en a un. */
export type Annonce = { etat: "a-relier" | "connexion" | "connecte"; qr?: string };

/** Ce que devient un message parti, retrouvé par l'`id` donné à l'envoi. Peut arriver plusieurs fois. */
export type Accuse = { id: string; stade: "distribue" | "lu" };

/** L'échec d'un message dont on est sûr qu'il n'est pas parti. Toute autre erreur laisse un doute. */
export class PasParti extends Error {}

/** Le compte de l'administrateur, vu par la boucle d'envoi : Baileys en vrai, un faux dans les tests. */
export interface WhatsApp {
  /** Reprend la session enregistrée, s'il y en a une, et la garde ouverte. */
  ouvrir(annoncer: (annonce: Annonce) => void, accuser: (accuse: Accuse) => void): Promise<void>;
  /** Commence une liaison : un QR code suit par `annoncer`. */
  relier(): Promise<void>;
  /** Se termine quand WhatsApp a accusé réception. */
  envoyer(numero: string, texte: string, id: string): Promise<void>;
  fermer(): Promise<void>;
}
