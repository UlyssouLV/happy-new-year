import { estAdministrateur } from "./session";

/** Un refus expliqué à l'administrateur. `code` dit à l'écran comment réagir. */
export class Refus extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }

  get reponse() {
    return Response.json({ code: this.code, message: this.message }, { status: this.statut });
  }
}

export type Corps = Record<string, unknown>;

/**
 * Lit le corps JSON. Exiger le type JSON oblige un autre site à demander la permission au navigateur,
 * qui la refuse : le cookie seul ne suffirait pas face à un site voisin sur le même domaine.
 */
export async function lireCorps(requete: Request): Promise<Corps> {
  if (requete.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new Refus(415, "format", "Cette requête doit être en JSON.");
  }
  const corps: unknown = await requete.json().catch(() => null);
  if (typeof corps !== "object" || corps === null || Array.isArray(corps)) {
    throw new Refus(400, "format", "Cette requête est illisible.");
  }
  return corps as Corps;
}

type Contexte = { params: Promise<{ id?: string } | undefined> };

/** Exige la session, puis transforme un refus en réponse. `id` est l'ami visé par l'adresse. */
function avecSession(traiter: (requete: Request, id: number) => Promise<Response>) {
  return async (requete: Request, contexte: Contexte): Promise<Response> => {
    try {
      if (!(await estAdministrateur())) {
        throw new Refus(401, "session", "Ta session a expiré. Reconnecte-toi dans un autre onglet, puis réessaie.");
      }
      return await traiter(requete, Number((await contexte.params)?.id));
    } catch (erreur) {
      if (erreur instanceof Refus) return erreur.reponse;
      throw erreur;
    }
  };
}

/** Enveloppe de toute requête d'administration qui agit : session, corps JSON et refus. */
export const requeteAdministrateur = (traiter: (corps: Corps, id: number) => unknown) =>
  avecSession(async (requete, id) => Response.json((await traiter(await lireCorps(requete), id)) ?? {}));

/** Enveloppe d'un fichier servi à l'administrateur. */
export const fichierAdministrateur = (servir: (requete: Request, id: number) => Response) =>
  avecSession(async (requete, id) => servir(requete, id));
