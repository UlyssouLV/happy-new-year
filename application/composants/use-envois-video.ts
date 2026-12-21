import { useEffect, useRef, useState } from "react";
import type { VideoAncree } from "@/lib/lettres";
import { TAILLE_MORCEAU } from "@/lib/morceaux";
import { deposer, lire } from "./requete";

const ATTENTE = 2000;
/** Après une mise en veille, une requête peut ne jamais finir : on la refait. */
const PATIENCE = 180_000;

/** Les envois que cette page mène, par vidéo, avec ce qui les retient s'il y a lieu. */
export type Envois = Record<string, { probleme?: string }>;

/**
 * Envoie des vidéos morceau par morceau. Seul le serveur sait ce qui est arrivé : après une coupure, on le lui
 * demande et on continue de là, aussi longtemps qu'il le faut. `noter` reçoit ce qu'il en dit.
 */
export function useEnvoisVideo(chemin: string, noter: (videos: VideoAncree[]) => void) {
  const [envois, setEnvois] = useState<Envois>({});
  const parti = useRef(false);
  useEffect(() => {
    parti.current = false;
    return () => {
      parti.current = true;
    };
  }, []);

  async function envoyerVideo({ fichier, recu }: VideoAncree, source: File) {
    const signaler = (probleme?: string) => setEnvois((avant) => ({ ...avant, [fichier]: { probleme } }));
    const finir = () => setEnvois(({ [fichier]: _, ...autres }) => autres);
    signaler();
    while (!parti.current) {
      let morceau: ArrayBuffer;
      try {
        morceau = await source.slice(recu, recu + TAILLE_MORCEAU).arrayBuffer();
      } catch {
        return finir(); // déplacé ou effacé : la page propose de le choisir de nouveau
      }
      const depot = await deposer<VideoAncree>(
        `${chemin}/videos/${fichier}/morceaux?debut=${recu}`,
        morceau,
        AbortSignal.timeout(PATIENCE),
      );
      let video: VideoAncree | undefined;
      if (depot.ok) {
        video = depot.donnees;
        signaler();
      } else {
        signaler(depot.code === "reseau" ? "Connexion coupée : l’envoi reprendra tout seul." : depot.message);
        await new Promise((resolve) => setTimeout(resolve, ATTENTE));
        const etat = await lire<{ videos: VideoAncree[] }>(`${chemin}/videos`);
        if (!etat.ok) continue;
        video = etat.donnees.videos.find((video) => video.fichier === fichier);
      }
      if (!video) return finir(); // retirée ou remplacée
      noter([video]);
      if (video.etat !== "envoi") return finir();
      recu = video.recu;
    }
  }

  return { envois, envoyerVideo };
}
