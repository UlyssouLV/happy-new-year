"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Ami } from "@/lib/amis";
import type { ImageAncree, PauseAncree, VideoAncree } from "@/lib/lettres";
import { type Ancre, AncresLettre } from "./ancres-lettre";
import { EtatLettre, EtatVoix } from "./etat";
import { deposer, envoyer, lire, type Reponse } from "./requete";
import { SuiviVideos } from "./suivi-videos";
import { useEnvoisVideo } from "./use-envois-video";

type Resume = Pick<Ami, "revision" | "etat" | "etatVoix" | "fichierVoix"> & {
  images: ImageAncree[];
  pauses: PauseAncree[];
  videos: VideoAncree[];
};

/** Pendant qu'une vidéo arrive ou se convertit, on demande où elle en est. */
const RELECTURE = 2000;

/** Un geste : ce qu'il demande une fois le texte enregistré, et ce qu'il annonce une fois fait. */
type Geste = {
  nom: "enregistrer" | "generer" | "valider" | "brouillon" | "image" | "ancre";
  suite?: (revision: number, confirmer: boolean) => Promise<Reponse<Resume>>;
  fait: string;
};

export function EditeurLettre({ ami }: { ami: Pick<Ami, "id" | "texte"> & Resume }) {
  const router = useRouter();
  const [texte, setTexte] = useState(ami.texte);
  const [enregistre, setEnregistre] = useState(ami.texte);
  const [{ revision, etat, etatVoix, fichierVoix, images, pauses, videos }, setResume] = useState<Resume>(ami);
  const [enCours, setEnCours] = useState<Geste["nom"]>();
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [aConfirmer, setAConfirmer] = useState<{ geste: Geste; message: string }>();
  const messages = useRef<HTMLDivElement>(null);
  const chemin = `/api/admin/amis/${ami.id}`;
  const occupe = enCours !== undefined;
  const modifie = texte !== enregistre;

  /** Seul l'avancement change ainsi : la place d'une vidéo ne vient que des gestes. */
  const noterAvancement = useCallback((recentes: VideoAncree[]) => {
    setResume((avant) => ({
      ...avant,
      videos: avant.videos.map((video) => {
        const recente = recentes.find(({ fichier }) => fichier === video.fichier);
        return recente ? { ...video, etat: recente.etat, recu: recente.recu, raison: recente.raison } : video;
      }),
    }));
  }, []);
  const { envois, envoyerVideo } = useEnvoisVideo(chemin, noterAvancement);
  const aRetenir = modifie || Object.keys(envois).length > 0;

  const enChemin = videos.some(({ etat }) => etat === "envoi" || etat === "conversion");
  useEffect(() => {
    if (!enChemin) return;
    const relecture = setInterval(async () => {
      const etat = await lire<{ videos: VideoAncree[] }>(`${chemin}/videos`);
      if (etat.ok) noterAvancement(etat.donnees.videos);
    }, RELECTURE);
    return () => clearInterval(relecture);
  }, [enChemin, chemin, noterAvancement]);

  useEffect(() => {
    if (!aRetenir) return;
    const retenir = (evenement: BeforeUnloadEvent) => evenement.preventDefault();
    window.addEventListener("beforeunload", retenir);
    return () => window.removeEventListener("beforeunload", retenir);
  }, [aRetenir]);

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
  const repasserEnBrouillon: Geste = {
    nom: "brouillon",
    suite: (revision, confirmer) => envoyer("DELETE", `${chemin}/lettre/validation`, { revision, confirmer }),
    fait: "Lettre repassée en brouillon.",
  };
  const ancrerImage = (position: number, photo: File): Geste => ({
    nom: "image",
    suite: (revision, confirmer) =>
      deposer(`${chemin}/images?position=${position}&revision=${revision}&confirmer=${confirmer}`, photo),
    fait: "Image ancrée.",
  });
  const ancrerVideo = (position: number, source: File): Geste => ({
    nom: "ancre",
    suite: async (revision, confirmer) => {
      const reponse = await envoyer<Resume>("POST", `${chemin}/videos`, {
        position,
        nom: source.name,
        taille: source.size,
        modifieLe: source.lastModified,
        revision,
        confirmer,
      });
      const video = reponse.ok && reponse.donnees.videos.find((video) => video.position === position);
      if (video) envoyerVideo(video, source); // sans attendre : la lettre reste modifiable pendant l'envoi
      return reponse;
    },
    fait: "Vidéo ancrée : son envoi commence.",
  });
  const poserPause = (position: number, duree: number): Geste => ({
    nom: "ancre",
    suite: (revision, confirmer) => envoyer("POST", `${chemin}/pauses`, { position, duree, revision, confirmer }),
    fait: "Pause placée.",
  });
  const adresseDe = ({ genre, cle }: Ancre) => `${chemin}/${genre}s/${cle}`;
  const nomDe = ({ genre }: Ancre) => ({ image: "Image", pause: "Pause", video: "Vidéo" })[genre];
  const deplacer = (ancre: Ancre, position: number): Geste => ({
    nom: "ancre",
    suite: (revision, confirmer) => envoyer("PATCH", adresseDe(ancre), { position, revision, confirmer }),
    fait: `${nomDe(ancre)} déplacée.`,
  });
  const retirer = (ancre: Ancre): Geste => ({
    nom: "ancre",
    suite: (revision, confirmer) => envoyer("DELETE", adresseDe(ancre), { revision, confirmer }),
    fait: `${nomDe(ancre)} retirée.`,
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
            {etat === "validee" && (
              <>
                {" "}
                {/* Un texte modifié la repassera en brouillon dès son enregistrement. */}
                <button
                  type="button"
                  className="discret"
                  disabled={occupe || modifie}
                  onClick={() => agir(repasserEnBrouillon)}
                >
                  Repasser en brouillon
                </button>
              </>
            )}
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
      <h3>Les images, les vidéos et les pauses</h3>
      <SuiviVideos
        videos={videos}
        envois={envois}
        occupe={occupe || modifie}
        reprendre={envoyerVideo}
        renvoyer={(position, source) => agir(ancrerVideo(position, source))}
      />
      {modifie ? (
        <p>Enregistre la lettre pour placer ses images, ses vidéos et ses pauses.</p>
      ) : (
        <AncresLettre
          key={enregistre} // un autre texte : le mot choisi n'est plus à la même place
          texte={enregistre}
          images={images}
          pauses={pauses}
          videos={videos}
          adresse={chemin}
          occupe={occupe}
          ancrerImage={(position, photo) => agir(ancrerImage(position, photo))}
          ancrerVideo={(position, source) => agir(ancrerVideo(position, source))}
          poserPause={(position, duree) => agir(poserPause(position, duree))}
          deplacer={(ancre, position) => agir(deplacer(ancre, position))}
          retirer={(ancre) => agir(retirer(ancre))}
        />
      )}
    </section>
  );
}
