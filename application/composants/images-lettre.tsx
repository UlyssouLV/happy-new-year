"use client";

import { Fragment, useState } from "react";
import type { ImageAncree } from "@/lib/lettres";
import { motsDuTexte } from "@/lib/mots";

const FORMATS = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

type Props = {
  texte: string;
  images: ImageAncree[];
  /** Où lire une image : `${adresse}/${fichier}`. */
  adresse: string;
  occupe: boolean;
  ancrer: (position: number, photo: File) => void;
  deplacer: (fichier: string, position: number) => void;
  retirer: (fichier: string) => void;
};

/** La lettre enregistrée, dont chaque mot se touche pour recevoir une image. */
export function ImagesLettre({ texte, images, adresse, occupe, ancrer, deplacer, retirer }: Props) {
  const [choisi, setChoisi] = useState<number>();
  const [enRoute, setEnRoute] = useState<string>();
  const mots = motsDuTexte(texte);
  const motChoisi = mots.find(({ position }) => position === choisi);
  const image = images.find(({ position }) => position !== null && position === choisi);
  const perdues = images.filter(({ position }) => position === null);

  function toucher(position: number) {
    if (enRoute) deplacer(enRoute, position);
    setEnRoute(undefined);
    setChoisi(position);
  }

  return (
    <>
      {perdues.map(({ fichier, mot }) => (
        <div key={fichier} className="avertissement">
          <p>L’image de « {mot} » a perdu son mot. Replace-la ou retire-la avant de valider.</p>
          <img src={`${adresse}/${fichier}`} alt="" />
          <p>
            <button type="button" disabled={occupe} onClick={() => setEnRoute(fichier)}>
              Replacer
            </button>{" "}
            <button type="button" className="discret" disabled={occupe} onClick={() => retirer(fichier)}>
              Retirer
            </button>
          </p>
        </div>
      ))}

      <p>Touche un mot pour y ancrer une image. Les mots surlignés en ont déjà une.</p>
      <div className="mots">
        {texte.slice(0, mots[0]?.position)}
        {mots.map((mot, rang) => (
          <Fragment key={mot.position}>
            <button
              type="button"
              disabled={occupe}
              aria-pressed={mot.position === choisi}
              data-image={images.some(({ position }) => position === mot.position) || undefined}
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
          <p>Touche le mot où placer l’image.</p>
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
                  if (photo) ancrer(motChoisi.position, photo);
                  target.value = ""; // pour pouvoir redonner la même photo après un échec
                }}
              />
            </label>
            {image && (
              <p>
                <button type="button" className="discret" disabled={occupe} onClick={() => setEnRoute(image.fichier)}>
                  Déplacer
                </button>{" "}
                <button type="button" className="discret" disabled={occupe} onClick={() => retirer(image.fichier)}>
                  Retirer l’image
                </button>
              </p>
            )}
          </div>
        )
      )}
    </>
  );
}
