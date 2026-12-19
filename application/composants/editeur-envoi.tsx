"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Ami } from "@/lib/amis";
import { EtatEnvoi } from "./etat";
import { envoyer } from "./requete";

type Envoi = Pick<Ami, "id" | "prenom" | "message" | "etat" | "etatEnvoi" | "raisonEnvoi">;

/** L'heure et le message WhatsApp d'un ami. Une fois parti, il se relit sans se modifier. */
export function EditeurEnvoi({ ami, heure: prevue }: { ami: Envoi; heure: string }) {
  const router = useRouter();
  const [heure, setHeure] = useState(prevue);
  const [message, setMessage] = useState(ami.message);
  const [erreur, setErreur] = useState("");
  const parti = ["en-cours", "envoye", "incertain"].includes(ami.etatEnvoi);

  async function soumettre(evenement: React.FormEvent) {
    evenement.preventDefault();
    const reponse = await envoyer("PATCH", `/api/admin/amis/${ami.id}/envoi`, { heure, message });
    setErreur(reponse.ok ? "" : reponse.message);
    if (reponse.ok) router.refresh();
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
          <button type="submit" disabled={heure === prevue && message === ami.message}>
            Enregistrer l’envoi
          </button>
        )}
        <p role="alert">{erreur}</p>
      </form>
    </section>
  );
}
