"use client";

import { useState } from "react";
import type { VideoAncree } from "@/lib/lettres";
import { ChoixFichier, VIDEOS } from "./choix-fichier";
import type { Envois } from "./use-envois-video";

type Props = {
  videos: VideoAncree[];
  envois: Envois;
  occupe: boolean;
  reprendre: (video: VideoAncree, source: File) => void;
  /** Recommence avec un fichier, sur le même mot. */
  renvoyer: (position: number, source: File) => void;
};

/** Les vidéos qui ne sont pas encore prêtes, et ce qu'elles attendent. */
export function SuiviVideos({ videos, envois, occupe, reprendre, renvoyer }: Props) {
  const [autreFichier, setAutreFichier] = useState<string>();
  return videos
    .filter(({ etat }) => etat !== "prete")
    .map((video) => {
      const { fichier, mot, position, etat, nom, taille, recu, raison } = video;
      const part = `${Math.floor((100 * recu) / taille)} %`;
      const envoi = envois[fichier];
      return (
        <div key={fichier} className={etat === "echec" ? "avertissement" : "suivi"}>
          {etat === "envoi" && (
            <>
              <p>
                Vidéo de « {mot} » : {envoi ? `envoi en cours, ${part}. Garde cette page ouverte.` : `envoi interrompu à ${part}.`}
              </p>
              <progress aria-label={`Envoi de ${nom}`} value={recu} max={taille} />
              {envoi?.probleme && <p role="alert">{envoi.probleme}</p>}
              {!envoi && (
                <>
                  <ChoixFichier
                    libelle={`Choisis de nouveau « ${nom} » pour reprendre`}
                    formats={VIDEOS}
                    occupe={occupe}
                    choisir={(source) => {
                      const meme = source.name === nom && source.size === taille && source.lastModified === video.modifieLe;
                      setAutreFichier(meme ? undefined : fichier);
                      if (meme) reprendre(video, source);
                    }}
                  />
                  {autreFichier === fichier && (
                    <p role="alert">
                      Ce n’est pas le fichier commencé. Pour en changer, touche le mot, puis « Remplacer la vidéo ».
                    </p>
                  )}
                </>
              )}
            </>
          )}
          {etat === "conversion" && (
            <p>Vidéo de « {mot} » : en conversion. Cela peut être long ; tu peux fermer cette page.</p>
          )}
          {etat === "echec" && (
            <>
              <p role="alert">
                Vidéo de « {mot} » : échec de la conversion. {raison}
              </p>
              {position !== null && (
                <ChoixFichier
                  libelle="Renvoyer une vidéo"
                  formats={VIDEOS}
                  occupe={occupe}
                  choisir={(source) => renvoyer(position, source)}
                />
              )}
            </>
          )}
        </div>
      );
    });
}
