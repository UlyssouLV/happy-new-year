"use client";

import { Fragment, useState } from "react";
import { DUREE_MAXIMALE, DUREE_MINIMALE, PAS_DUREE } from "@/lib/chronologie";
import type { ImageAncree, PauseAncree } from "@/lib/lettres";
import { motsDuTexte } from "@/lib/mots";

const FORMATS = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

type Props = {
  texte: string;
  images: ImageAncree[];
  pauses: PauseAncree[];
  /** Où lire une image : `${adresse}/${fichier}`. */
  adresse: string;
  occupe: boolean;
  ancrerImage: (position: number, photo: File) => void;
  poserPause: (position: number, duree: number) => void;
  deplacer: (ancre: Ancre, position: number) => void;
  retirer: (ancre: Ancre) => void;
};

/** Ce qu'on déplace ou retire : une image par son fichier, une pause par son numéro. */
export type Ancre = { genre: "image" | "pause"; cle: string | number };

const secondes = (duree: number) => `${duree.toLocaleString("fr-FR")} s`;

/** La lettre enregistrée, dont chaque mot se touche pour recevoir une image, une pause ou les deux. */
export function AncresLettre(props: Props) {
  const { texte, images, pauses, adresse, occupe, ancrerImage, poserPause, deplacer, retirer } = props;
  const [choisi, setChoisi] = useState<number>();
  const [enRoute, setEnRoute] = useState<Ancre>();
  const mots = motsDuTexte(texte);
  const motChoisi = mots.find(({ position }) => position === choisi);
  const image = images.find(({ position }) => position !== null && position === choisi);
  const pause = pauses.find(({ position }) => position !== null && position === choisi);
  const perdues = [
    ...images.map(({ fichier, position, mot }) => ({
      ancre: { genre: "image", cle: fichier } as Ancre,
      position,
      nom: `L’image de « ${mot} »`,
      apercu: `${adresse}/${fichier}`,
    })),
    ...pauses.map(({ id, position, mot, duree }) => ({
      ancre: { genre: "pause", cle: id } as Ancre,
      position,
      nom: `La pause de ${secondes(duree)} après « ${mot} »`,
      apercu: undefined,
    })),
  ].filter(({ position }) => position === null);

  function toucher(position: number) {
    if (enRoute) deplacer(enRoute, position);
    setEnRoute(undefined);
    setChoisi(position);
  }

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
        Touche un mot pour y ancrer une image ou placer une pause après lui. Un mot surligné a une image, un mot
        souligné est suivi d’une pause.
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
          <p>{enRoute.genre === "image" ? "Touche le mot où placer l’image." : "Touche le mot que la pause doit suivre."}</p>
          <button type="button" className="discret" onClick={() => setEnRoute(undefined)}>
            Annuler
          </button>
        </div>
      ) : (
        motChoisi && (
          <div className="outils">
            <p>« {motChoisi.texte} »</p>
            {image && <img src={`${adresse}/${image.fichier}`} alt={`Image ancrée sur ${motChoisi.texte}`} />}
            <label>
              {image ? "Remplacer" : "Choisir une photo"}
              <input
                type="file"
                accept={FORMATS}
                disabled={occupe}
                onChange={({ target }) => {
                  const photo = target.files?.[0];
                  if (photo) ancrerImage(motChoisi.position, photo);
                  target.value = ""; // pour pouvoir redonner la même photo après un échec
                }}
              />
            </label>
            {image && (
              <p>
                <button
                  type="button"
                  className="discret"
                  disabled={occupe}
                  onClick={() => setEnRoute({ genre: "image", cle: image.fichier })}
                >
                  Déplacer l’image
                </button>{" "}
                <button
                  type="button"
                  className="discret"
                  disabled={occupe}
                  onClick={() => retirer({ genre: "image", cle: image.fichier })}
                >
                  Retirer l’image
                </button>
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
                    <button
                      type="button"
                      className="discret"
                      disabled={occupe}
                      onClick={() => setEnRoute({ genre: "pause", cle: pause.id })}
                    >
                      Déplacer la pause
                    </button>{" "}
                    <button
                      type="button"
                      className="discret"
                      disabled={occupe}
                      onClick={() => retirer({ genre: "pause", cle: pause.id })}
                    >
                      Retirer la pause
                    </button>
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
