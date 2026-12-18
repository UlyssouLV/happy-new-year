export type Reponse<T> = { ok: true; donnees: T } | { ok: false; code: string; message: string };

/** Envoie une requête d'administration. Ne lève jamais : une saisie ne doit pas disparaître sur une erreur. */
export async function envoyer<T>(methode: string, chemin: string, corps: unknown = {}): Promise<Reponse<T>> {
  try {
    const reponse = await fetch(chemin, {
      method: methode,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corps),
    });
    const donnees = await reponse.json();
    return reponse.ok ? { ok: true, donnees } : { ok: false, code: donnees.code, message: donnees.message };
  } catch {
    return { ok: false, code: "reseau", message: "Le serveur ne répond pas. Rien n’est perdu ici : réessaie." };
  }
}
