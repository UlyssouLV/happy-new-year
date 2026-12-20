"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { EtatWhatsApp } from "@/lib/whatsapp";
import { envoyer } from "./requete";

const LIBELLES: Record<EtatWhatsApp, string> = {
  muet: "Le processus d’envoi est arrêté : rien ne partira",
  "a-relier": "Non connecté : rien ne partira",
  connexion: "Connexion en cours",
  connecte: "Connecté",
};

/** Montre si WhatsApp est connecté, et le QR code pour le relier. La page se met à jour seule. */
export function LiaisonWhatsApp({ etat, qr }: { etat: EtatWhatsApp; qr?: string }) {
  const router = useRouter();
  const [erreur, setErreur] = useState("");

  // Un QR code ne vaut que quelques secondes ; le reste du temps, rien ne presse.
  useEffect(() => {
    const minuteur = setInterval(() => router.refresh(), etat === "connexion" ? 2000 : 10_000);
    return () => clearInterval(minuteur);
  }, [etat, router]);

  async function relier() {
    const reponse = await envoyer("POST", "/api/admin/whatsapp/liaison");
    setErreur(reponse.ok ? "" : reponse.message);
    router.refresh();
  }

  return (
    <section aria-label="WhatsApp">
      <p>
        WhatsApp :{" "}
        <span className="etat" data-whatsapp={etat}>
          {LIBELLES[etat]}
        </span>{" "}
        {etat === "a-relier" && (
          <button type="button" onClick={relier}>
            Relier WhatsApp
          </button>
        )}
      </p>
      {qr && (
        <>
          <img className="qr" src={qr} alt="QR code à scanner avec WhatsApp" />
          <p>Sur ton téléphone : WhatsApp, Réglages, Appareils connectés, Connecter un appareil, puis scanne ce code.</p>
        </>
      )}
      <p role="alert">{erreur}</p>
    </section>
  );
}
