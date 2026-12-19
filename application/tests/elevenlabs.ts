import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

type Demande = { chemin: string; cle?: string; corps: Record<string, unknown> };
type Reponse = { statut?: number; corps: unknown };

/** Une voix inventée : chaque caractère dure un dixième de seconde. */
export function voixInventee(texte: string, audio: string | Uint8Array = `son de : ${texte}`, caracteres = [...texte]) {
  return {
    audio_base64: Buffer.from(audio).toString("base64"),
    alignment: {
      characters: caracteres,
      character_start_times_seconds: caracteres.map((_, i) => i / 10),
      character_end_times_seconds: caracteres.map((_, i) => (i + 1) / 10),
    },
  };
}

/** Un vrai MP3, silencieux, qu'un navigateur sait lire : des trames vides de 1152 échantillons, à 128 kbit/s et 44,1 kHz. */
export function sonMuet(secondes: number) {
  const trame = Buffer.alloc(417);
  trame.set([0xff, 0xfb, 0x90, 0xc4]);
  return Buffer.concat(Array(Math.ceil((secondes * 44100) / 1152)).fill(trame));
}

/** Prend la place d'ElevenLabs : aucun test ne sort de cette machine. */
export class FauxElevenLabs {
  readonly demandes: Demande[] = [];
  repondre: (texte: string) => Reponse | Promise<Reponse> = (texte) => ({ corps: voixInventee(texte) });
  private serveur?: Server;

  async lancer() {
    const serveur = createServer(async (requete, reponse) => {
      let recu = "";
      for await (const morceau of requete) recu += morceau;
      const corps = JSON.parse(recu);
      this.demandes.push({ chemin: requete.url!, cle: requete.headers["xi-api-key"] as string, corps });
      const { statut = 200, corps: rendu } = await this.repondre(corps.text);
      reponse.writeHead(statut, { "content-type": "application/json" }).end(JSON.stringify(rendu));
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
