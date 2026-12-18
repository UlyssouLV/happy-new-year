"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Ami } from "@/lib/amis";
import { envoyer } from "./requete";

/** Ajoute un ami, ou modifie celui qu'on lui donne. */
export function FicheAmi({ ami }: { ami?: Pick<Ami, "id" | "prenom" | "numeroAffiche"> }) {
  const router = useRouter();
  const [prenom, setPrenom] = useState(ami?.prenom ?? "");
  const [numero, setNumero] = useState(ami?.numeroAffiche ?? "");
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    setErreur("");
    setInfo("");
    const reponse = ami
      ? await envoyer<Ami>("PATCH", `/api/admin/amis/${ami.id}`, { prenom, numero })
      : await envoyer<Ami>("POST", "/api/admin/amis", { prenom, numero });
    if (!reponse.ok) return setErreur(reponse.message);
    if (!ami) return window.location.assign(`/admin/amis/${reponse.donnees.id}`);
    setPrenom(reponse.donnees.prenom);
    setNumero(reponse.donnees.numeroAffiche);
    setInfo("Fiche enregistrée.");
    router.refresh();
  }

  return (
    <form method="post" onSubmit={soumettre} className="fiche">
      <label>
        Prénom
        <input value={prenom} onChange={(e) => setPrenom(e.target.value)} required autoComplete="off" />
      </label>
      <label>
        Numéro WhatsApp
        <input
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          type="tel"
          required
          autoComplete="off"
          placeholder="06 12 34 56 78"
        />
      </label>
      <button type="submit">{ami ? "Enregistrer la fiche" : "Ajouter"}</button>
      <p role="alert">{erreur}</p>
      <p role="status">{info}</p>
    </form>
  );
}

export function RetraitAmi({ id, prenom }: { id: number; prenom: string }) {
  const [confirmation, setConfirmation] = useState(false);
  const [erreur, setErreur] = useState("");

  if (!confirmation) {
    return (
      <button type="button" className="discret" onClick={() => setConfirmation(true)}>
        Retirer {prenom}
      </button>
    );
  }
  return (
    <div className="avertissement">
      <p>Retirer {prenom} efface aussi sa lettre, et son lien ne marchera plus.</p>
      <button
        type="button"
        onClick={async () => {
          const reponse = await envoyer("DELETE", `/api/admin/amis/${id}`);
          if (reponse.ok) window.location.assign("/admin");
          else setErreur(reponse.message);
        }}
      >
        Retirer définitivement
      </button>{" "}
      <button type="button" className="discret" onClick={() => setConfirmation(false)}>
        Annuler
      </button>
      <p role="alert">{erreur}</p>
    </div>
  );
}
