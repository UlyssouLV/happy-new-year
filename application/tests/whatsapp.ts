import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export type MessageRecu = { numero: string; texte: string };
/** Ce que répond WhatsApp à un message : reçu, refusé avec une raison, ou plus rien du tout. */
export type Sort = { recu: true } | { refus: string } | "silence";

/** Prend la place de WhatsApp et du téléphone de l'administrateur : aucun message ne sort de cette machine. */
export class FauxWhatsApp {
  readonly messages: MessageRecu[] = [];
  repondre: (message: MessageRecu) => Sort | Promise<Sort> = () => ({ recu: true });
  private relie = false;
  private qr?: string;
  private coupe = false;
  private serveur?: Server;

  /** L'administrateur scanne le QR code affiché. */
  scanner() {
    if (!this.qr) throw new Error("Aucun QR code à scanner.");
    this.qr = undefined;
    this.relie = true;
  }

  couper(coupe = true) {
    this.coupe = coupe;
  }

  /** Un compte déjà relié, pour les tests qui ne parlent que d'envois. */
  dejaRelie() {
    this.relie = true;
  }

  private get etat() {
    if (this.relie) return { etat: this.coupe ? "connexion" : "connecte" };
    return this.qr ? { etat: "connexion", qr: this.qr } : { etat: "a-relier" };
  }

  async lancer() {
    const serveur = createServer(async (requete, reponse) => {
      let recu = "";
      for await (const morceau of requete) recu += morceau;
      const rendre = (corps: unknown) => reponse.end(JSON.stringify(corps));
      if (requete.url === "/relier") this.qr = "qr-de-test";
      if (requete.url !== "/messages") return rendre(this.etat);
      const message = JSON.parse(recu) as MessageRecu;
      this.messages.push(message);
      const sort = await this.repondre(message);
      if (sort !== "silence") rendre(sort);
    });
    this.serveur = serveur;
    await new Promise<void>((pret) => serveur.listen(0, "127.0.0.1", pret));
    return `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  }

  arreter() {
    this.serveur?.closeAllConnections();
    this.serveur?.close();
  }
}
