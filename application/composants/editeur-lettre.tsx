"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Ami } from "@/lib/amis";
import { EtatLettre, EtatVoix } from "./etat";
import { envoyer } from "./requete";

type Resume = Pick<Ami, "revision" | "etat" | "etatVoix" | "fichierVoix">;
type Geste = "enregistrer" | "generer" | "valider";

/** Ce que chaque geste demande après l'enregistrement, et ce qu'il annonce une fois fait. */
const GESTES: Record<Geste, { suite?: string; fait: string }> = {
  enregistrer: { fait: "Lettre enregistrée." },
  generer: { suite: "voix", fait: "Voix générée : écoute-la avant de valider." },
  valider: { suite: "lettre/validation", fait: "Lettre validée." },
};

export function EditeurLettre({ ami }: { ami: Pick<Ami, "id" | "texte"> & Resume }) {
  const router = useRouter();
  const [texte, setTexte] = useState(ami.texte);
  const [enregistre, setEnregistre] = useState(ami.texte);
  const [{ revision, etat, etatVoix, fichierVoix }, setResume] = useState<Resume>(ami);
  const [enCours, setEnCours] = useState<Geste>();
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [aConfirmer, setAConfirmer] = useState<{ geste: Geste; message: string }>();
  const occupe = enCours !== undefined;
  const modifie = texte !== enregistre;

  useEffect(() => {
    if (!modifie) return;
    const retenir = (evenement: BeforeUnloadEvent) => evenement.preventDefault();
    window.addEventListener("beforeunload", retenir);
    return () => window.removeEventListener("beforeunload", retenir);
  }, [modifie]);

  /** Tout geste enregistre d'abord : on ne génère ni ne valide jamais autre chose que le texte affiché. */
  async function agir(geste: Geste, confirmer = false) {
    setEnCours(geste);
    setErreur("");
    setInfo("");
    setAConfirmer(undefined);
    try {
      const chemin = `/api/admin/amis/${ami.id}`;
      const { suite, fait } = GESTES[geste];
      let reponse = await envoyer<Resume>("PUT", `${chemin}/lettre`, { texte, revision, confirmer });
      if (reponse.ok) {
        setEnregistre(texte);
        setResume(reponse.donnees);
        if (suite) {
          const { revision } = reponse.donnees;
          reponse = await envoyer<Resume>("POST", `${chemin}/${suite}`, { revision, confirmer });
          if (reponse.ok) setResume(reponse.donnees);
        }
      }
      if (reponse.ok) {
        setInfo(fait);
        router.refresh();
      } else if (reponse.code === "confirmation") {
        setAConfirmer({ geste, message: reponse.message });
      } else if (geste === "generer" && reponse.code === "reseau") {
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
          <button type="button" disabled={occupe || !modifie} onClick={() => agir("enregistrer")}>
            Enregistrer
          </button>{" "}
          <button
            type="button"
            className={etatVoix === "a-jour" && !modifie ? "discret" : undefined}
            disabled={occupe || !texte.trim()}
            onClick={() => agir("generer")}
          >
            {fichierVoix ? "Régénérer la voix" : "Générer la voix"}
          </button>{" "}
          <button type="button" disabled={occupe || (etat === "validee" && !modifie)} onClick={() => agir("valider")}>
            Valider la lettre
          </button>
        </p>
      )}
      <p role="alert">{erreur}</p>
      <p role="status">
        {enCours === "generer"
          ? "La voix se prépare. Cela peut prendre quelques minutes : laisse cette page ouverte."
          : modifie
            ? "Modifications non enregistrées."
            : info}
      </p>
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
          src={`/api/admin/amis/${ami.id}/voix?fichier=${fichierVoix}`}
        />
      )}
      {etatVoix === "a-jour" && !modifie && (
        <p>
          <a href={`/admin/amis/${ami.id}/apercu`} target="_blank">
            Voir l’aperçu
          </a>
        </p>
      )}
    </section>
  );
}
