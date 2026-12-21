import http from "node:http";
import type { AddressInfo } from "node:net";

const PAS = 50;

/** Une connexion entre le téléphone et l'application, dont le débit des vidéos se règle à tout instant. */
export class Connexion {
  url = "";
  /** Octets de vidéo par seconde, partagés entre les demandes. À 0, plus rien n'arrive. */
  debit = Infinity;
  /** Ce que le téléphone a reçu des vidéos, et ce qu'il en a demandé. */
  recu = 0;
  readonly plages: string[] = [];
  private readonly enCours = new Set<http.ServerResponse>();
  private readonly serveur: http.Server;

  constructor(cible: string) {
    this.serveur = http.createServer((requete, reponse) => {
      const video = requete.url!.includes("/videos/");
      if (video) this.plages.push(requete.headers.range ?? "");
      const amont = http.request(cible + requete.url, { method: requete.method, headers: requete.headers }, (recue) => {
        reponse.writeHead(recue.statusCode!, recue.headers);
        if (video) void this.verser(recue, reponse);
        else recue.pipe(reponse);
      });
      requete.pipe(amont);
      reponse.on("close", () => amont.destroy());
      amont.on("error", () => reponse.destroy());
    });
  }

  async lancer() {
    await new Promise<void>((resolve) => this.serveur.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.serveur.address() as AddressInfo).port}`;
    return this;
  }

  private async verser(recue: http.IncomingMessage, reponse: http.ServerResponse) {
    this.enCours.add(reponse);
    try {
      let credit = 0;
      for await (const morceau of recue as AsyncIterable<Buffer>) {
        for (let debut = 0; debut < morceau.length; ) {
          while (credit < 1) {
            await new Promise((resolve) => setTimeout(resolve, PAS));
            if (reponse.destroyed) return;
            credit += (this.debit / this.enCours.size) * (PAS / 1000);
          }
          const envoye = morceau.subarray(debut, debut + Math.min(Math.floor(credit), morceau.length));
          reponse.write(envoye);
          this.recu += envoye.length;
          debut += envoye.length;
          credit -= envoye.length;
        }
      }
      reponse.end();
    } catch {
      reponse.destroy();
    } finally {
      this.enCours.delete(reponse);
    }
  }

  /** Coupe net ce qui est en train d'arriver, comme un téléphone qui change de réseau. */
  couper() {
    for (const reponse of this.enCours) reponse.destroy();
  }

  arreter() {
    this.serveur.closeAllConnections();
    this.serveur.close();
  }
}
