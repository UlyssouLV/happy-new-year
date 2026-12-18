"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Ami, Etat } from "@/lib/amis";
import { EtatLettre } from "./etat";
import { envoyer } from "./requete";

type Resume = { revision: number; etat: Etat };
type Geste = "enregistrer" | "valider";

export function EditeurLettre({ ami }: { ami: Pick<Ami, "id" | "texte" | "revision" | "etat"> }) {
  const router = useRouter();
  const [texte, setTexte] = useState(ami.texte);
  const [enregistre, setEnregistre] = useState(ami.texte);
  const [{ revision, etat }, setResume] = useState<Resume>(ami);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [aConfirmer, setAConfirmer] = useState<{ geste: Geste; message: string }>();
  const modifie = texte !== enregistre;

  useEffect(() => {
    if (!modifie) return;
    const retenir = (evenement: BeforeUnloadEvent) => evenement.preventDefault();
    window.addEventListener("beforeunload", retenir);
    return () => window.removeEventListener("beforeunload", retenir);
  }, [modifie]);

  /** Valider enregistre d'abord : on ne valide jamais autre chose que le texte affiché. */
  async function agir(geste: Geste, confirmer = false) {
    setOccupe(true);
    setErreur("");
    setInfo("");
    setAConfirmer(undefined);
    try {
      const chemin = `/api/admin/amis/${ami.id}/lettre`;
      let reponse = await envoyer<Resume>("PUT", chemin, { texte, revision, confirmer });
      if (reponse.ok) {
        setEnregistre(texte);
        setResume(reponse.donnees);
        if (geste === "valider") {
          reponse = await envoyer<Resume>("POST", `${chemin}/validation`, { revision: reponse.donnees.revision });
          if (reponse.ok) setResume(reponse.donnees);
        }
      }
      if (reponse.ok) {
        setInfo(geste === "valider" ? "Lettre validée." : "Lettre enregistrée.");
        router.refresh();
      } else if (reponse.code === "confirmation") {
        setAConfirmer({ geste, message: reponse.message });
      } else {
        setErreur(reponse.message);
      }
    } finally {
      setOccupe(false);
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
          <button type="button" disabled={occupe || (etat === "validee" && !modifie)} onClick={() => agir("valider")}>
            Valider la lettre
          </button>
        </p>
      )}
      <p role="alert">{erreur}</p>
      <p role="status">{modifie ? "Modifications non enregistrées." : info}</p>
    </section>
  );
}
