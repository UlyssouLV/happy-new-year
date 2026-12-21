export type Reponse<T> = { ok: true; donnees: T } | { ok: false; code: string; message: string };

/** Envoie une requête d'administration. Ne lève jamais : une saisie ne doit pas disparaître sur une erreur. */
async function demander<T>(chemin: string, options: RequestInit): Promise<Reponse<T>> {
  try {
    const reponse = await fetch(chemin, options);
    const donnees = await reponse.json();
    return reponse.ok ? { ok: true, donnees } : { ok: false, code: donnees.code, message: donnees.message };
  } catch {
    return { ok: false, code: "reseau", message: "Le serveur ne répond pas. Rien n’est perdu ici : réessaie." };
  }
}

export const envoyer = <T>(methode: string, chemin: string, corps: unknown = {}) =>
  demander<T>(chemin, {
    method: methode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
  });

/** Dépose un fichier tel quel ; le serveur reconnaît lui-même son format. */
export const deposer = <T>(chemin: string, contenu: File | ArrayBuffer, signal?: AbortSignal) =>
  demander<T>(chemin, {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: contenu,
    signal,
  });

export const lire = <T>(chemin: string) => demander<T>(chemin, {});
