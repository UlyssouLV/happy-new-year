"use client";

import { Fragment, useState } from "react";
import { DUREE_MAXIMALE, DUREE_MINIMALE, ecrireDuree, PAS_DUREE } from "@/lib/chronologie";
import type { ImageAncree, PauseAncree, VideoAncree } from "@/lib/lettres";
import { motsDuTexte } from "@/lib/mots";
import { ChoixFichier, PHOTOS, VIDEOS } from "./choix-fichier";

type Props = {
  texte: string;
  images: ImageAncree[];
  pauses: PauseAncree[];
  videos: VideoAncree[];
  /** Les images et les vidéos sont dessous. */
  adresse: string;
  occupe: boolean;
  ancrerImage: (position: number, photo: File) => void;
  ancrerVideo: (position: number, video: File) => void;
  poserPause: (position: number, duree: number) => void;
  deplacer: (ancre: Ancre, position: number) => void;
  retirer: (ancre: Ancre) => void;
};

/** Ce qu'on déplace ou retire : une image ou une vidéo par son fichier, une pause par son numéro. */
export type Ancre = { genre: "image" | "pause" | "video"; cle: string | number };

/** Ce qui change d'un genre d'ancre à l'autre : son nom, son adresse sous celle de l'ami, et la consigne pour la placer. */
export const GENRES: Record<Ancre["genre"], { nom: string; article: string; dossier: string; cible: string }> = {
  image: { nom: "Image", article: "l’image", dossier: "images", cible: "Touche le mot où placer l’image." },
  video: { nom: "Vidéo", article: "la vidéo", dossier: "videos", cible: "Touche le mot où placer la vidéo." },
  pause: { nom: "Pause", article: "la pause", dossier: "pauses", cible: "Touche le mot que la pause doit suivre." },
};

/** La lettre enregistrée, dont chaque mot se touche pour recevoir une image ou une vidéo, et une pause. */
export function AncresLettre(props: Props) {
  const { texte, images, pauses, videos, adresse, occupe, ancrerImage, ancrerVideo, poserPause, deplacer, retirer } = props;
  const [choisi, setChoisi] = useState<number>();
  const [enRoute, setEnRoute] = useState<Ancre>();
  const mots = motsDuTexte(texte);
  const motChoisi = mots.find(({ position }) => position === choisi);
  const image = images.find(({ position }) => position !== null && position === choisi);
  const pause = pauses.find(({ position }) => position !== null && position === choisi);
  const video = videos.find(({ position }) => position !== null && position === choisi);
  const perdues = [
    ...images.map(({ fichier, position, mot }) => ({
      ancre: { genre: "image", cle: fichier } as Ancre,
      position,
      nom: `L’image de « ${mot} »`,
      apercu: `${adresse}/images/${fichier}`,
    })),
    ...videos.map(({ fichier, position, mot }) => ({
      ancre: { genre: "video", cle: fichier } as Ancre,
      position,
      nom: `La vidéo de « ${mot} »`,
      apercu: undefined,
    })),
    ...pauses.map(({ id, position, mot, duree }) => ({
      ancre: { genre: "pause", cle: id } as Ancre,
      position,
      nom: `La pause de ${ecrireDuree(duree)} après « ${mot} »`,
      apercu: undefined,
    })),
  ].filter(({ position }) => position === null);

  function toucher(position: number) {
    if (enRoute) deplacer(enRoute, position);
    setEnRoute(undefined);
    setChoisi(position);
  }

  const gestes = (ancre: Ancre) => (
    <GestesAncre ancre={ancre} occupe={occupe} deplacer={setEnRoute} retirer={retirer} />
  );

  return (
    <>
      {perdues.map(({ ancre, nom, apercu }) => (
        <div key={`${ancre.genre} ${ancre.cle}`} className="avertissement">
          <p>{nom} a perdu son mot. Replace-la ou retire-la avant de valider.</p>
          {apercu && <img src={apercu} alt="" />}
          <p>
            <button type="button" disabled={occupe} onClick={() => setEnRoute(ancre)}>
              Replacer
            </button>{" "}
            <button type="button" className="discret" disabled={occupe} onClick={() => retirer(ancre)}>
              Retirer
            </button>
          </p>
        </div>
      ))}

      <p>
        Touche un mot pour y ancrer une image ou une vidéo, ou placer une pause après lui. Un mot surligné en vert a une
        image, en jaune une vidéo ; un mot souligné est suivi d’une pause.
      </p>
      <div className="mots">
        {texte.slice(0, mots[0]?.position)}
        {mots.map((mot, rang) => (
          <Fragment key={mot.position}>
            <button
              type="button"
              disabled={occupe}
              aria-pressed={mot.position === choisi}
              data-image={images.some(({ position }) => position === mot.position) || undefined}
              data-video={videos.some(({ position }) => position === mot.position) || undefined}
              data-pause={pauses.some(({ position }) => position === mot.position) || undefined}
              onClick={() => toucher(mot.position)}
            >
              {mot.texte}
            </button>
            {texte.slice(mot.position + mot.texte.length, mots[rang + 1]?.position)}
          </Fragment>
        ))}
      </div>

      {enRoute ? (
        <div className="outils">
          <p>{GENRES[enRoute.genre].cible}</p>
          <button type="button" className="discret" onClick={() => setEnRoute(undefined)}>
            Annuler
          </button>
        </div>
      ) : (
        motChoisi && (
          <div className="outils">
            <p>« {motChoisi.texte} »</p>
            {image && <img src={`${adresse}/images/${image.fichier}`} alt={`Image ancrée sur ${motChoisi.texte}`} />}
            {video?.etat === "prete" && (
              <video
                key={video.fichier}
                aria-label={`Vidéo ancrée sur ${motChoisi.texte}`}
                controls
                playsInline
                preload="metadata"
                src={`${adresse}/videos/${video.fichier}`}
              />
            )}
            {!video && (
              <ChoixFichier
                libelle={image ? "Remplacer" : "Choisir une photo"}
                formats={PHOTOS}
                occupe={occupe}
                choisir={(photo) => ancrerImage(motChoisi.position, photo)}
              />
            )}
            {!image && (
              <ChoixFichier
                libelle={video ? "Remplacer la vidéo" : "Choisir une vidéo (5 Go au plus)"}
                formats={VIDEOS}
                occupe={occupe}
                choisir={(source) => ancrerVideo(motChoisi.position, source)}
              />
            )}
            {video && (
              <p>
                {gestes({ genre: "video", cle: video.fichier })}
              </p>
            )}
            {image && (
              <p>
                {gestes({ genre: "image", cle: image.fichier })}
              </p>
            )}
            <form
              key={`${motChoisi.position} ${pause?.id}`} // un autre mot ou une autre pause : la durée proposée change
              onSubmit={(evenement) => {
                evenement.preventDefault();
                poserPause(motChoisi.position, Number(new FormData(evenement.currentTarget).get("duree")));
              }}
            >
              <label>
                Pause après ce mot, en secondes
                <input
                  type="number"
                  name="duree"
                  required
                  min={DUREE_MINIMALE}
                  max={DUREE_MAXIMALE}
                  step={PAS_DUREE}
                  defaultValue={pause?.duree ?? 2}
                  readOnly={occupe}
                />
              </label>
              <p>
                <button type="submit" disabled={occupe}>
                  {pause ? "Changer la durée" : "Ajouter la pause"}
                </button>
                {pause && (
                  <>
                    {" "}
                    {gestes({ genre: "pause", cle: pause.id })}
                  </>
                )}
              </p>
            </form>
          </div>
        )
      )}
    </>
  );
}

type PropsGestes = {
  ancre: Ancre;
  occupe: boolean;
  deplacer: (ancre: Ancre) => void;
  retirer: (ancre: Ancre) => void;
};

/** Déplacer ou retirer ce que porte le mot choisi. */
function GestesAncre({ ancre, occupe, deplacer, retirer }: PropsGestes) {
  const { article } = GENRES[ancre.genre];
  return (
    <>
      <button type="button" className="discret" disabled={occupe} onClick={() => deplacer(ancre)}>
        Déplacer {article}
      </button>{" "}
      <button type="button" className="discret" disabled={occupe} onClick={() => retirer(ancre)}>
        Retirer {article}
      </button>
    </>
  );
}
