"use client";

import { useState } from "react";
import { envoyer } from "./requete";

export function Connexion() {
  const [erreur, setErreur] = useState("");

  async function connecter(donnees: FormData) {
    const reponse = await envoyer("POST", "/api/admin/connexion", { motDePasse: donnees.get("motDePasse") });
    if (reponse.ok) window.location.assign("/admin");
    else setErreur(reponse.message);
  }

  return (
    <form action={connecter} className="fiche">
      <label>
        Mot de passe
        <input name="motDePasse" type="password" autoComplete="current-password" required autoFocus />
      </label>
      <button type="submit">Se connecter</button>
      <p role="alert">{erreur}</p>
    </form>
  );
}

export function Deconnexion() {
  return (
    <button
      type="button"
      className="discret"
      onClick={async () => {
        await envoyer("POST", "/api/admin/deconnexion");
        window.location.assign("/admin/connexion");
      }}
    >
      Se déconnecter
    </button>
  );
}
