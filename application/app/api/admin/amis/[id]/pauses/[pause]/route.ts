import { requeteAdministrateur } from "@/lib/api";
import { deplacerPause, retirerPause } from "@/lib/pauses";

export const PATCH = requeteAdministrateur((corps, id, pause) => deplacerPause(id, pause, corps));
export const DELETE = requeteAdministrateur((corps, id, pause) => retirerPause(id, pause, corps));
