"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Ami } from "@/lib/amis";
import type { ImageAncree } from "@/lib/lettres";
import { EtatLettre, EtatVoix } from "./etat";
import { ImagesLettre } from "./images-lettre";
import { deposer, envoyer, type Reponse } from "./requete";

type Resume = Pick<Ami, "revision" | "etat" | "etatVoix" | "fichierVoix"> & { images: ImageAncree[] };

/** Un geste : ce qu'il demande une fois le texte enregistré, et ce qu'il annonce une fois fait. */
type Geste = {
  nom: "enregistrer" | "generer" | "valider" | "image";
  suite?: (revision: number, confirmer: boolean) => Promise<Reponse<Resume>>;
  fait: string;
};

export function EditeurLettre({ ami }: { ami: Pick<Ami, "id" | "texte"> & Resume }) {
  const router = useRouter();
  const [texte, setTexte] = useState(ami.texte);
  const [enregistre, setEnregistre] = useState(ami.texte);
  const [{ revision, etat, etatVoix, fichierVoix, images }, setResume] = useState<Resume>(ami);
  const [enCours, setEnCours] = useState<Geste["nom"]>();
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [aConfirmer, setAConfirmer] = useState<{ geste: Geste; message: string }>();
  const messages = useRef<HTMLDivElement>(null);
  const chemin = `/api/admin/amis/${ami.id}`;
  const occupe = enCours !== undefined;
  const modifie = texte !== enregistre;

  useEffect(() => {
    if (!modifie) return;
    const retenir = (evenement: BeforeUnloadEvent) => evenement.preventDefault();
    window.addEventListener("beforeunload", retenir);
    return () => window.removeEventListener("beforeunload", retenir);
  }, [modifie]);

  // Le geste a pu partir du bas de la page : un refus ne doit pas rester hors de l'écran.
  useEffect(() => {
    if (erreur || aConfirmer) messages.current?.scrollIntoView({ block: "nearest" });
  }, [erreur, aConfirmer]);

  const enregistrer: Geste = { nom: "enregistrer", fait: "Lettre enregistrée." };
  const generer: Geste = {
    nom: "generer",
    suite: (revision, confirmer) => envoyer("POST", `${chemin}/voix`, { revision, confirmer }),
    fait: "Voix générée : écoute-la avant de valider.",
  };
  const valider: Geste = {
    nom: "valider",
    suite: (revision) => envoyer("POST", `${chemin}/lettre/validation`, { revision }),
    fait: "Lettre validée.",
  };
  const ancrer = (position: number, photo: File): Geste => ({
    nom: "image",
    suite: (revision, confirmer) =>
      deposer(`${chemin}/images?position=${position}&revision=${revision}&confirmer=${confirmer}`, photo),
    fait: "Image ancrée.",
  });
  const deplacer = (fichier: string, position: number): Geste => ({
    nom: "image",
    suite: (revision, confirmer) => envoyer("PATCH", `${chemin}/images/${fichier}`, { position, revision, confirmer }),
    fait: "Image déplacée.",
  });
  const retirer = (fichier: string): Geste => ({
    nom: "image",
    suite: (revision, confirmer) => envoyer("DELETE", `${chemin}/images/${fichier}`, { revision, confirmer }),
    fait: "Image retirée.",
  });

  /** Tout geste enregistre d'abord : on ne génère ni ne valide jamais autre chose que le texte affiché. */
  async function agir(geste: Geste, confirmer = false) {
    setEnCours(geste.nom);
    setErreur("");
    setInfo("");
    setAConfirmer(undefined);
    try {
      let reponse = await envoyer<Resume>("PUT", `${chemin}/lettre`, { texte, revision, confirmer });
      if (reponse.ok) {
        setEnregistre(texte);
        setResume(reponse.donnees);
        if (geste.suite) {
          reponse = await geste.suite(reponse.donnees.revision, confirmer);
          if (reponse.ok) setResume(reponse.donnees);
        }
      }
      if (reponse.ok) {
        setInfo(geste.fait);
        router.refresh();
      } else if (reponse.code === "confirmation") {
        setAConfirmer({ geste, message: reponse.message });
      } else if (geste.nom === "generer" && reponse.code === "reseau") {
        // Le serveur continue sans nous : régénérer tout de suite pourrait être payé deux fois.
        setErreur("La connexion a été coupée. La voix arrive peut-être encore : recharge la page dans une minute.");
      } else {
        setErreur(reponse.message);
      }
    } finally {
      setEnCours(undefined);
    }
  }

  return (
    <section>
      <h2>
        La lettre <EtatLettre etat={etat} />
      </h2>
      <textarea
        aria-label="Texte de la lettre"
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        readOnly={occupe}
        rows={18}
      />
      <div ref={messages}>
        {aConfirmer ? (
          <div className="avertissement" role="alert">
            <p>{aConfirmer.message}</p>
            <button type="button" onClick={() => agir(aConfirmer.geste, true)}>
              Corriger quand même
            </button>{" "}
            <button type="button" className="discret" onClick={() => setAConfirmer(undefined)}>
              Annuler
            </button>
          </div>
        ) : (
          <p>
            <button type="button" disabled={occupe || !modifie} onClick={() => agir(enregistrer)}>
              Enregistrer
            </button>{" "}
            <button
              type="button"
              className={etatVoix === "a-jour" && !modifie ? "discret" : undefined}
              disabled={occupe || !texte.trim()}
              onClick={() => agir(generer)}
            >
              {fichierVoix ? "Régénérer la voix" : "Générer la voix"}
            </button>{" "}
            <button type="button" disabled={occupe || (etat === "validee" && !modifie)} onClick={() => agir(valider)}>
              Valider la lettre
            </button>
          </p>
        )}
        <p role="alert">{erreur}</p>
        <p role="status">
          {enCours === "generer"
            ? "La voix se prépare. Cela peut prendre quelques minutes : laisse cette page ouverte."
            : enCours === "image"
              ? "L’image se prépare…"
              : modifie
                ? "Modifications non enregistrées."
                : info}
        </p>
      </div>
      <h3>
        La voix <EtatVoix etat={modifie && etatVoix === "a-jour" ? "perimee" : etatVoix} />
      </h3>
      {fichierVoix && (
        // Le nom du fichier change à chaque génération : le lecteur recharge alors le son.
        <audio
          key={fichierVoix}
          aria-label="Voix de la lettre"
          controls
          preload="metadata"
          src={`${chemin}/voix?fichier=${fichierVoix}`}
        />
      )}
      {etatVoix === "a-jour" && !modifie && (
        <p>
          <a href={`/admin/amis/${ami.id}/apercu`} target="_blank">
            Voir l’aperçu
          </a>
        </p>
      )}
      <h3>Les images</h3>
      {modifie ? (
        <p>Enregistre la lettre pour placer ses images.</p>
      ) : (
        <ImagesLettre
          key={enregistre} // un autre texte : le mot choisi n'est plus à la même place
          texte={enregistre}
          images={images}
          adresse={`${chemin}/images`}
          occupe={occupe}
          ancrer={(position, photo) => agir(ancrer(position, photo))}
          deplacer={(fichier, position) => agir(deplacer(fichier, position))}
          retirer={(fichier) => agir(retirer(fichier))}
        />
      )}
    </section>
  );
}
