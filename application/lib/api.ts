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

/** Une photo d'iPhone pèse quelques mégaoctets ; au-delà de cette limite, ce n'en est sans doute pas une. */
const POIDS_MAXIMAL = 40 * 1024 * 1024;

/** Lit un fichier déposé. Son type est imposé pour la même raison que celui du JSON. */
async function lireFichier(requete: Request): Promise<Buffer> {
  if (requete.headers.get("content-type") !== "application/octet-stream") {
    throw new Refus(415, "format", "Cette requête doit porter un fichier.");
  }
  const tropLourd = new Refus(413, "poids", "Ce fichier est trop lourd : 40 Mo au plus.");
  if (Number(requete.headers.get("content-length")) > POIDS_MAXIMAL) throw tropLourd;
  const recu = await requete.arrayBuffer().catch(() => {
    throw new Refus(400, "coupure", "La connexion a été coupée pendant l’envoi.");
  });
  const contenu = Buffer.from(recu);
  if (contenu.length > POIDS_MAXIMAL) throw tropLourd;
  return contenu;
}

/** `fichier` est l'image ou la vidéo et `pause` la pause visées par l'adresse, quand il y en a une. */
type Contexte = { params: Promise<{ id?: string; fichier?: string; pause?: string } | undefined> };

/** Exige la session, puis transforme un refus en réponse. `id` est l'ami visé par l'adresse, `cleAncre` ce qui désigne son image, sa vidéo ou sa pause. */
function avecSession(traiter: (requete: Request, id: number, cleAncre: string) => Promise<Response>) {
  return async (requete: Request, contexte: Contexte): Promise<Response> => {
    try {
      if (!(await estAdministrateur())) {
        throw new Refus(401, "session", "Ta session a expiré. Reconnecte-toi dans un autre onglet, puis réessaie.");
      }
      const { id, fichier, pause } = (await contexte.params) ?? {};
      return await traiter(requete, Number(id), fichier ?? pause ?? "");
    } catch (erreur) {
      if (erreur instanceof Refus) return erreur.reponse;
      throw erreur;
    }
  };
}

/** Enveloppe de toute requête d'administration qui agit : session, corps JSON et refus. */
export const requeteAdministrateur = (traiter: (corps: Corps, id: number, cleAncre: string) => unknown) =>
  avecSession(async (requete, id, cleAncre) =>
    Response.json((await traiter(await lireCorps(requete), id, cleAncre)) ?? {}),
  );

/** Enveloppe d'un dépôt de fichier : le reste de la demande est dans l'adresse. */
export const depotAdministrateur = (
  traiter: (contenu: Buffer, parametres: URLSearchParams, id: number, cleAncre: string) => unknown,
) =>
  avecSession(async (requete, id, cleAncre) =>
    Response.json(await traiter(await lireFichier(requete), new URL(requete.url).searchParams, id, cleAncre)),
  );

/** Enveloppe d'une lecture par l'administrateur : un fichier, ou l'état des envois. */
export const lectureAdministrateur = (servir: (requete: Request, id: number, fichier: string) => Response) =>
  avecSession(async (requete, id, fichier) => servir(requete, id, fichier));
