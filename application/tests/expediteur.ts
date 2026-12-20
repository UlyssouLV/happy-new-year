// Le processus d'envoi tel qu'il est livré, relié au faux WhatsApp du test.
import { lancer } from "../expediteur/boucle.ts";
import { type Accuse, type Annonce, PasParti, type WhatsApp } from "../expediteur/whatsapp.ts";

const url = process.env.FAUX_WHATSAPP!;

class ClientDeTest implements WhatsApp {
  private suivi?: NodeJS.Timeout;

  async ouvrir(annoncer: (annonce: Annonce) => void, accuser: (accuse: Accuse) => void) {
    const lire = async () => {
      const { accuses, ...annonce } = (await (await fetch(url)).json()) as Annonce & { accuses: Accuse[] };
      annoncer(annonce);
      accuses.forEach(accuser); // les mêmes à chaque fois : WhatsApp aussi se répète
    };
    await lire();
    this.suivi = setInterval(() => lire().catch(() => {}), 50);
  }

  async relier() {
    await fetch(`${url}/relier`, { method: "POST" });
  }

  async envoyer(numero: string, texte: string, id: string) {
    const reponse = await fetch(`${url}/messages`, { method: "POST", body: JSON.stringify({ numero, texte, id }) });
    const sort = (await reponse.json()) as { refus?: string };
    if (sort.refus) throw new PasParti(sort.refus);
  }

  async fermer() {
    clearInterval(this.suivi);
  }
}

await lancer(new ClientDeTest());
