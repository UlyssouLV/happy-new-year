"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Ami } from "@/lib/amis";
import { EtatEnvoi, type Suivi } from "./etat";
import { envoyer } from "./requete";

type Envoi = Pick<Ami, "id" | "message"> & Suivi;

/** L'heure et le message WhatsApp d'un ami. Une fois parti, il se relit sans se modifier. */
export function EditeurEnvoi({ ami, heure: prevue }: { ami: Envoi; heure: string }) {
  const router = useRouter();
  const [heure, setHeure] = useState(prevue);
  const [message, setMessage] = useState(ami.message);
  const [erreur, setErreur] = useState("");
  const parti = ["en-cours", "envoye", "incertain", "manuel"].includes(ami.etatEnvoi);
  const modifie = heure !== prevue || message !== ami.message;

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    const reponse = await envoyer("PATCH", `/api/admin/amis/${ami.id}/envoi`, { heure, message });
    setErreur(reponse.ok ? "" : reponse.message);
    if (reponse.ok) router.refresh();
  }

  /** Le serveur retire d'abord l'ami de la file : WhatsApp ne s'ouvre que si c'est fait. */
  async function envoyerMoiMeme() {
    const reponse = await envoyer<{ adresse: string }>("POST", `/api/admin/amis/${ami.id}/envoi/manuel`);
    setErreur(reponse.ok ? "" : reponse.message);
    if (!reponse.ok) return;
    // Dans cet onglet : après une attente, un navigateur refuse d'en ouvrir un autre.
    window.location.assign(reponse.donnees.adresse);
    router.refresh(); // sur un téléphone, WhatsApp s'ouvre à côté et cette page reste
  }

  return (
    <section>
      <h2>
        L’envoi <EtatEnvoi ami={ami} />
      </h2>
      <form method="post" onSubmit={soumettre} className="fiche envoi">
        <label>
          Heure d’envoi, à Paris
          <input
            type="datetime-local"
            value={heure}
            onChange={(e) => setHeure(e.target.value)}
            required
            readOnly={parti}
          />
        </label>
        <label>
          Message WhatsApp. Vide, il redevient le message type.
          <textarea
            name="message"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            readOnly={parti}
          />
        </label>
        {!parti && (
          <button type="submit" disabled={!modifie}>
            Enregistrer l’envoi
          </button>
        )}
        {ami.etatEnvoi !== "envoye" && (
          <>
            <button type="button" className="discret" disabled={modifie} onClick={envoyerMoiMeme}>
              Envoyer moi-même
            </button>
            <p>
              {modifie
                ? "Enregistre l’envoi avant de l’envoyer toi-même."
                : "Ouvre WhatsApp avec ce message prêt. Le message automatique, lui, ne partira plus."}
            </p>
          </>
        )}
        <p role="alert">{erreur}</p>
      </form>
    </section>
  );
}
