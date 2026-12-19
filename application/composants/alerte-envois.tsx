"use client";

import { useEffect, useState } from "react";
import type { Alertes } from "@/lib/whatsapp";
import { envoyer, lire } from "./requete";

const WHATSAPP: Record<NonNullable<Alertes["whatsapp"]>, string> = {
  muet: "Le processus d’envoi est arrêté : aucun message ne partira.",
  "a-relier": "WhatsApp n’est pas connecté : aucun message ne partira.",
  coupe: "WhatsApp ne répond plus depuis plus d’une minute. Les messages attendent son retour.",
};

/** Ce qui empêche les messages de partir, en tête de toute l'administration, et le geste qui reprend la file. */
export function AlerteEnvois({ initiales }: { initiales: Alertes }) {
  const [alertes, setAlertes] = useState(initiales);
  const [erreur, setErreur] = useState("");

  useEffect(() => setAlertes(initiales), [initiales]);

  // Sans recharger la page : une lettre en cours d'écriture ne doit pas disparaître si la session a expiré.
  useEffect(() => {
    const minuteur = setInterval(async () => {
      const reponse = await lire<Alertes>("/api/admin/envois/alertes");
      if (reponse.ok) setAlertes(reponse.donnees);
    }, 10_000);
    return () => clearInterval(minuteur);
  }, []);

  async function reprendre() {
    const reponse = await envoyer<Alertes>("POST", "/api/admin/envois/reprise");
    setErreur(reponse.ok ? "" : reponse.message);
    if (reponse.ok) setAlertes(reponse.donnees);
  }

  const { suspension, whatsapp } = alertes;
  if (!suspension && !whatsapp) return null;
  return (
    <div className="avertissement" role="alert" data-suspension={suspension?.cause}>
      {suspension && (
        <>
          <p>
            <strong>La file des envois est suspendue.</strong> <Cause {...suspension} />
          </p>
          <p>Une fois le problème réglé, reprends la file : les envois en retard partiront un par un, espacés de 20 minutes.</p>
        </>
      )}
      {whatsapp && (
        <p>
          {WHATSAPP[whatsapp]} {whatsapp === "a-relier" && <a href="/admin">Relier WhatsApp</a>}
        </p>
      )}
      {suspension && (
        <button type="button" onClick={reprendre}>
          Reprendre la file
        </button>
      )}
      {erreur && <p>{erreur}</p>}
    </div>
  );
}

function Cause({ cause, ami }: NonNullable<Alertes["suspension"]>) {
  if (cause === "deconnexion") return "WhatsApp s’est déconnecté.";
  if (!ami) return cause === "echec" ? "Un message n’est pas parti." : "Un message est peut-être parti, peut-être pas.";
  const fiche = <a href={`/admin/amis/${ami.id}`}>{ami.prenom}</a>;
  if (ami.etatEnvoi === "echec") {
    return (
      <>
        Le message de {fiche} n’est pas parti : {ami.raisonEnvoi}. Donne-lui une nouvelle heure, ou envoie-le toi-même.
      </>
    );
  }
  if (ami.etatEnvoi === "incertain") {
    return (
      <>
        Le message de {fiche} est peut-être parti, peut-être pas : vérifie dans WhatsApp. Il ne repartira pas seul.
      </>
    );
  }
  return <>Le problème venait du message de {fiche} ; il est réglé.</>;
}
